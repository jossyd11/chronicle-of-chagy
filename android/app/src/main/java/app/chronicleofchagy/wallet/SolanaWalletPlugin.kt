package app.chronicleofchagy.wallet

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.util.Base64
import androidx.activity.ComponentActivity
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.solana.mobilewalletadapter.clientlib.ActivityResultSender
import com.solana.mobilewalletadapter.clientlib.ConnectionIdentity
import com.solana.mobilewalletadapter.clientlib.MobileWalletAdapter
import com.solana.mobilewalletadapter.clientlib.Solana
import com.solana.mobilewalletadapter.clientlib.TransactionResult
import com.solana.mobilewalletadapter.common.signin.SignInWithSolana
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

/**
 * `SolanaWallet` for the game (src/ui/economy/nativeWallet.ts): the phone's own Solana wallet
 * through Mobile Wallet Adapter. On a Seeker that is the Seed Vault Wallet (keys in the secure
 * hardware); elsewhere any MWA wallet (Phantom, Solflare, Backpack…).
 *
 * Sign-in only: `signIn` is Sign In With Solana (the wallet shows a sign-in for our domain and
 * builds the standard message); `signMessage` signs one UTF-8 message, detached. No transaction is
 * ever built or sent here.
 */
@CapacitorPlugin(name = "SolanaWallet")
class SolanaWalletPlugin : Plugin() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private var sender: ActivityResultSender? = null
    private lateinit var adapter: MobileWalletAdapter

    override fun load() {
        // must be created while the activity is being created (it registers for activity results)
        sender = (activity as? ComponentActivity)?.let { ActivityResultSender(it) }
        adapter = MobileWalletAdapter(
            ConnectionIdentity(
                identityUri = Uri.parse(IDENTITY_URI),
                iconUri = Uri.parse("icon-192.png"),
                identityName = "YAWA ZONE",
            ),
        ).apply {
            blockchain = Solana.Mainnet
            authToken = prefs().getString(KEY_TOKEN, null)
        }
    }

    private fun prefs() = context.getSharedPreferences("solana_wallet", Context.MODE_PRIVATE)

    /** Is any Mobile Wallet Adapter wallet installed? */
    @PluginMethod
    fun available(call: PluginCall) {
        val intent = Intent(Intent.ACTION_VIEW, Uri.parse("solana-wallet:/v1/associate/local"))
        val found = intent.resolveActivity(context.packageManager) != null
        call.resolve(JSObject().apply {
            put("available", found && sender != null)
        })
    }

    @PluginMethod
    fun signMessage(call: PluginCall) {
        val message = call.getString("message")
        if (message.isNullOrEmpty() || message.length > 2000) return call.reject("Nothing to sign.")
        val s = sender ?: return call.reject("The wallet cannot be opened from here.")
        scope.launch {
            val result = runCatching {
                adapter.transact(s) { auth ->
                    val account = auth.accounts.first()
                    val signed = signMessagesDetached(arrayOf(message.toByteArray(Charsets.UTF_8)), arrayOf(account.publicKey))
                    Triple(account.publicKey, signed.messages.first().signatures.first(), auth.walletUriBase)
                }
            }.getOrElse { return@launch call.reject("The wallet could not be reached: ${it.message ?: "error"}") }
            when (result) {
                is TransactionResult.Success -> {
                    adapter.authToken?.let { prefs().edit().putString(KEY_TOKEN, it).apply() }
                    val (pub, sig, _) = result.payload
                    call.resolve(JSObject().apply {
                        put("address", Base58.encode(pub))
                        put("signature", Base64.encodeToString(sig, Base64.NO_WRAP))
                    })
                }
                is TransactionResult.NoWalletFound -> call.reject("No Solana wallet app was found on this phone.", "NO_WALLET")
                is TransactionResult.Failure -> {
                    // a stale approval: forget it so the next try asks the wallet again
                    adapter.authToken = null
                    prefs().edit().remove(KEY_TOKEN).apply()
                    call.reject(if (result.e is java.util.concurrent.CancellationException) "Cancelled in the wallet." else "The wallet did not sign: ${result.message}")
                }
            }
        }
    }

    /**
     * Sign In With Solana. The wallet builds the standard message from these fields (our domain,
     * statement, nonce and times), shows it as a sign-in, and signs it. If a wallet does not support
     * sign-in, the library falls back to signing the same message.
     */
    @PluginMethod
    fun signIn(call: PluginCall) {
        val s = sender ?: return call.reject("The wallet cannot be opened from here.")
        val domain = call.getString("domain")
        if (domain.isNullOrEmpty()) return call.reject("Bad sign-in request: no domain.")
        val payload = runCatching {
            SignInWithSolana.Payload(
                // address: null as String? picks the String overload (there is also a byte[] one)
                domain, null as String?, call.getString("statement"), call.getString("uri")?.let { Uri.parse(it) },
                call.getString("version") ?: "1", call.getString("chainId"), call.getString("nonce"),
                call.getString("issuedAt"), call.getString("expirationTime"), null, null, null,
            )
        }.getOrElse { return call.reject("Bad sign-in request: ${it.message}") }
        scope.launch {
            val result = runCatching { adapter.signIn(s, payload) }
                .getOrElse { return@launch call.reject("The wallet could not be reached: ${it.message ?: "error"}") }
            when (result) {
                is TransactionResult.Success -> {
                    adapter.authToken?.let { prefs().edit().putString(KEY_TOKEN, it).apply() }
                    val r = result.payload
                    call.resolve(JSObject().apply {
                        put("address", Base58.encode(r.publicKey))
                        put("signedMessage", Base64.encodeToString(r.signedMessage, Base64.NO_WRAP))
                        put("signature", Base64.encodeToString(r.signature, Base64.NO_WRAP))
                    })
                }
                is TransactionResult.NoWalletFound -> call.reject("No Solana wallet app was found on this phone.", "NO_WALLET")
                is TransactionResult.Failure -> {
                    adapter.authToken = null
                    prefs().edit().remove(KEY_TOKEN).apply()
                    call.reject(if (result.e is java.util.concurrent.CancellationException) "Cancelled in the wallet." else "The wallet did not sign in: ${result.message}")
                }
            }
        }
    }

    /** Forget the wallet's approval (the next signature asks again). */
    @PluginMethod
    fun disconnect(call: PluginCall) {
        val s = sender
        val token = adapter.authToken
        adapter.authToken = null
        prefs().edit().remove(KEY_TOKEN).apply()
        if (s == null || token == null) return call.resolve()
        scope.launch {
            runCatching { adapter.transact(s) { deauthorize(token) } }
            call.resolve()
        }
    }

    companion object {
        private const val KEY_TOKEN = "authToken"
        const val IDENTITY_URI = "https://yawazoneera.netlify.app"
    }
}

/** Solana addresses are base58 public keys. */
internal object Base58 {
    private const val ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"

    fun encode(input: ByteArray): String {
        if (input.isEmpty()) return ""
        var zeros = 0
        while (zeros < input.size && input[zeros].toInt() == 0) zeros++
        val digits = IntArray(input.size * 2)
        var len = 0
        for (b in input) {
            var carry = b.toInt() and 0xff
            for (i in 0 until len) {
                carry += digits[i] shl 8
                digits[i] = carry % 58
                carry /= 58
            }
            while (carry > 0) {
                digits[len++] = carry % 58
                carry /= 58
            }
        }
        val sb = StringBuilder()
        repeat(zeros) { sb.append('1') }
        for (i in len - 1 downTo 0) sb.append(ALPHABET[digits[i]])
        return sb.toString()
    }
}
