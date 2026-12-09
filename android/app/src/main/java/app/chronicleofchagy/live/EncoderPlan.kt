package app.chronicleofchagy.live

import android.media.MediaCodecInfo
import android.media.MediaCodecInfo.CodecProfileLevel
import android.media.MediaCodecList
import android.media.MediaFormat
import android.util.Log
import com.haishinkit.codec.VideoCodecProfileLevel

/**
 * Picks the best H.264 settings this phone's encoder really supports, so the stream looks as good
 * as Kick allows without the encoder refusing the format:
 * - High profile (better picture for the same bitrate), then Main, then Baseline;
 * - the lowest H.264 level that covers the size and frame rate (1080p60 needs level 4.2);
 * - 60 fps only when the encoder can do it at that size, else 30;
 * - constant bitrate (what Kick asks for) when the encoder offers it.
 *
 * HaishinKit opens the first AVC encoder in the system list (MediaCodec.createEncoderByType), so
 * that is the one checked here.
 */
data class EncoderPlan(
    val profileLevel: VideoCodecProfileLevel,
    val fps: Int,
    val cbr: Boolean,
    val encoderName: String,
) {
    /** For the GO LIVE panel, e.g. "H.264 High 4.2 · CBR · 60 fps". */
    val label: String
        get() {
            val p = when (profileLevel.profile) {
                CodecProfileLevel.AVCProfileHigh -> "High"
                CodecProfileLevel.AVCProfileMain -> "Main"
                else -> "Baseline"
            }
            val l = LEVEL_NAMES[profileLevel.level] ?: ""
            return "H.264 $p $l · ${if (cbr) "CBR" else "VBR"} · $fps fps"
        }

    companion object {
        private const val TAG = "KickLive"
        private const val AVC = MediaFormat.MIMETYPE_VIDEO_AVC
        private val PROFILES = listOf(CodecProfileLevel.AVCProfileHigh, CodecProfileLevel.AVCProfileMain, CodecProfileLevel.AVCProfileBaseline)

        /** H.264 levels by their limits: (level, max macroblocks per frame, max macroblocks per second). */
        private val LEVELS = listOf(
            Triple(CodecProfileLevel.AVCLevel31, 3_600, 108_000),
            Triple(CodecProfileLevel.AVCLevel32, 5_120, 216_000),
            Triple(CodecProfileLevel.AVCLevel4, 8_192, 245_760),
            Triple(CodecProfileLevel.AVCLevel41, 8_192, 245_760),
            Triple(CodecProfileLevel.AVCLevel42, 8_704, 522_240),
            Triple(CodecProfileLevel.AVCLevel5, 22_080, 589_824),
            Triple(CodecProfileLevel.AVCLevel51, 36_864, 983_040),
            Triple(CodecProfileLevel.AVCLevel52, 36_864, 2_073_600),
        )

        private val LEVEL_NAMES = mapOf(
            CodecProfileLevel.AVCLevel31 to "3.1", CodecProfileLevel.AVCLevel32 to "3.2", CodecProfileLevel.AVCLevel4 to "4.0",
            CodecProfileLevel.AVCLevel41 to "4.1", CodecProfileLevel.AVCLevel42 to "4.2", CodecProfileLevel.AVCLevel5 to "5.0",
            CodecProfileLevel.AVCLevel51 to "5.1", CodecProfileLevel.AVCLevel52 to "5.2",
        )

        /** The lowest level whose limits cover this size and frame rate. */
        fun neededLevel(width: Int, height: Int, fps: Int): Int {
            val mbs = ((width + 15) / 16) * ((height + 15) / 16)
            return LEVELS.firstOrNull { mbs <= it.second && mbs.toLong() * fps <= it.third }?.first ?: CodecProfileLevel.AVCLevel52
        }

        private fun entry(profile: Int, level: Int): VideoCodecProfileLevel? =
            VideoCodecProfileLevel.values().firstOrNull { it.mime == AVC && it.profile == profile && it.level == level }

        fun plan(width: Int, height: Int, wantFps: Int): EncoderPlan {
            val info: MediaCodecInfo? = runCatching {
                MediaCodecList(MediaCodecList.REGULAR_CODECS).codecInfos.firstOrNull { i -> i.isEncoder && i.supportedTypes.any { it.equals(AVC, ignoreCase = true) } }
            }.getOrNull()
            val caps = runCatching { info?.getCapabilitiesForType(AVC) }.getOrNull()
            val fps = when {
                caps == null -> wantFps
                runCatching { caps.videoCapabilities?.areSizeAndRateSupported(width, height, wantFps.toDouble()) ?: true }.getOrDefault(true) -> wantFps
                else -> minOf(wantFps, 30)
            }
            val need = neededLevel(width, height, fps)
            val levels = caps?.profileLevels.orEmpty()
            // a profile counts when the encoder reports it at the needed level or above (AVC level constants grow with the level)
            val profile = PROFILES.firstOrNull { p -> levels.any { it.profile == p && it.level >= need } }
            val chosen = when {
                profile != null -> entry(profile, need)
                // the encoder under-reports its levels: keep its best profile at the needed level, it usually copes
                levels.isNotEmpty() -> PROFILES.firstOrNull { p -> levels.any { it.profile == p } }?.let { entry(it, need) }
                else -> null
            } ?: entry(CodecProfileLevel.AVCProfileBaseline, need) ?: VideoCodecProfileLevel.H264_BASELINE_4_2
            val cbr = runCatching { caps?.encoderCapabilities?.isBitrateModeSupported(MediaCodecInfo.EncoderCapabilities.BITRATE_MODE_CBR) == true }.getOrDefault(false)
            val plan = EncoderPlan(chosen, fps, cbr, info?.name ?: "default")
            Log.i(TAG, "encoder ${plan.encoderName}: ${plan.label} at ${width}x$height")
            return plan
        }
    }
}
