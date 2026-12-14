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
import com.solana.mobilewalletadapter.clientlib.protocol.JsonRpc20Client
import com.solana.mobilewalletadapter.common.ProtocolContract
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

/**
 * `SolanaWallet` for the game (src/ui/economy/nativeWallet.ts): the phone's own Solana wallet
 * through Mobile Wallet Adapter. On a Seeker that is the Seed Vault Wallet (keys in the secure
 * hardware); elsewhere any MWA wallet (Phantom, Solflare, Backpack…).
 *
 * Sign-in only: `signIn` connects and signs one Sign In With Solana message. No transaction is
 * ever built or sent here.
 */
@CapacitorPlugin(name = "SolanaWallet")
class SolanaWalletPlugin : Plugin() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private var sender: ActivityResultSender? = null
    private lateinit var adapter: MobileWalletAdapter
    /** One wallet visit at a time (a second tap while the wallet is open would fail inside the library). */
    @Volatile private var busy = false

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
        }
        // builds before 9 kept the wallet's token; it is no longer used
        prefs().edit().remove(KEY_TOKEN).apply()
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

    /**
     * Sign In With Solana in one wallet visit, the same way with every MWA wallet: connect (the
     * wallet's own Connect screen), then sign the standard sign-in text for the connected address.
     * `template` is that text with `{ADDRESS}` where the address goes (src/core/solana/siws.ts).
     *
     * Not the library's signIn: in clientlib-ktx 2.1.1 its fallback for wallets that return no
     * sign-in result dereferences a null address (`addressRaw!!`) and fails after the user approved.
     * Wallets that recognise the sign-in text (Phantom does) show it as a sign-in for our domain.
     */
    @PluginMethod
    fun signIn(call: PluginCall) {
        val template = call.getString("template")
        if (template.isNullOrEmpty() || template.length > 2000 || !template.contains(ADDRESS)) return call.reject("Bad sign-in request.", "BAD_REQUEST")
        val s = sender ?: return call.reject("The wallet cannot be opened from here.", "NO_WALLET")
        if (busy) return call.reject("The wallet is already open.", "BUSY")
        busy = true
        // always a fresh approval: a remembered token goes stale when the player removes the app in the wallet
        adapter.authToken = null
        scope.launch {
            val result = try {
                adapter.transact(s) { auth ->
                    val account = auth.accounts.firstOrNull() ?: throw IllegalStateException("The wallet shared no account.")
                    val text = template.replace(ADDRESS, Base58.encode(account.publicKey)).toByteArray(Charsets.UTF_8)
                    val signed = signMessagesDetached(arrayOf(text), arrayOf(account.publicKey)).messages.firstOrNull()
                    val sig = signed?.signatures?.firstOrNull() ?: throw IllegalStateException("The wallet returned no signature.")
                    Triple(account.publicKey, text, sig)
                }
            } catch (e: Exception) {
                TransactionResult.Failure<Triple<ByteArray, ByteArray, ByteArray>>(e.message ?: "error", e)
            } finally {
                busy = false
                adapter.authToken = null
            }
            when (result) {
                is TransactionResult.Success -> {
                    val (pub, text, sig) = result.payload
                    call.resolve(JSObject().apply {
                        put("address", Base58.encode(pub))
                        put("signedMessage", Base64.encodeToString(text, Base64.NO_WRAP))
                        put("signature", Base64.encodeToString(sig, Base64.NO_WRAP))
                    })
                }
                is TransactionResult.NoWalletFound -> call.reject("No Solana wallet app was found on this phone.", "NO_WALLET")
                is TransactionResult.Failure -> {
                    val (code, text) = explain(result)
                    call.reject(text, code)
                }
            }
        }
    }

    /** A failure as a code the game understands and words the player does. */
    private fun explain(f: TransactionResult.Failure<*>): Pair<String, String> {
        var e: Throwable? = f.e
        while (e != null && e !is JsonRpc20Client.JsonRpc20RemoteException && e.cause != null && e.cause !== e) e = e.cause
        val remote = e as? JsonRpc20Client.JsonRpc20RemoteException
        return when {
            remote?.code == ProtocolContract.ERROR_AUTHORIZATION_FAILED || remote?.code == ProtocolContract.ERROR_NOT_SIGNED ->
                "DECLINED" to "Not approved in the wallet."
            remote != null -> "WALLET_ERROR" to "The wallet refused the request (${remote.code}: ${remote.message ?: "no detail"})."
            f.e is java.util.concurrent.TimeoutException || f.e.cause is java.util.concurrent.TimeoutException || f.message.contains("Timed out") ->
                "TIMEOUT" to "The wallet did not answer in time."
            f.e is kotlinx.coroutines.CancellationException || f.message.contains("cancel", true) || f.message.contains("interrupted", true) ->
                "CLOSED" to "The wallet was closed before it finished."
            else -> "FAILED" to "The wallet could not finish: ${f.message}"
        }
    }

    /** Nothing is remembered between sign-ins, so there is nothing to forget. */
    @PluginMethod
    fun disconnect(call: PluginCall) {
        adapter.authToken = null
        prefs().edit().remove(KEY_TOKEN).apply()
        call.resolve()
    }

    companion object {
        private const val KEY_TOKEN = "authToken"
        private const val ADDRESS = "{ADDRESS}"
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
