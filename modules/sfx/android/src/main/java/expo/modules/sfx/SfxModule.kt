package expo.modules.sfx

import android.media.AudioAttributes
import android.media.AudioManager
import android.media.SoundPool
import android.util.Log
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.ConcurrentHashMap

/** Effetti sonori con SoundPool: già decodificati in memoria, sovrapponibili, senza interrompere la musica. */
class SfxModule : Module() {
  private var pool: SoundPool? = null
  private val ids = ConcurrentHashMap<String, Int>()
  private val ready = ConcurrentHashMap.newKeySet<Int>()
  private val streams = ArrayDeque<Int>()

  private fun pool(): SoundPool = pool ?: SoundPool.Builder()
    .setMaxStreams(8)
    .setAudioAttributes(
      AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_GAME)
        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
        .build()
    )
    .build()
    .also { created ->
      created.setOnLoadCompleteListener { _, id, status ->
        if (status == 0) ready.add(id)
        Log.i("Sfx", if (status == 0) "caricati ${ready.size}" else "errore $status nel caricare $id")
      }
      pool = created
    }

  /** I tasti del volume regolano sempre i suoni del gioco, anche nei momenti di silenzio. */
  private fun ownVolumeKeys() {
    val activity = appContext.currentActivity ?: return
    activity.runOnUiThread { activity.volumeControlStream = AudioManager.STREAM_MUSIC }
  }
  private fun silence() = synchronized(streams) {
    streams.forEach { pool?.stop(it) }
    streams.clear()
  }

  override fun definition() = ModuleDefinition {
    Name("Sfx")

    Function("load") { name: String, path: String ->
      if (ids.isEmpty()) ownVolumeKeys()
      ids.getOrPut(name) { pool().load(path, 1) }
    }

    Function("play") { name: String, volume: Double, rate: Double ->
      val id = ids[name]
      if (id == null || !ready.contains(id)) return@Function false
      val v = volume.toFloat().coerceIn(0f, 1f)
      val stream = pool().play(id, v, v, 1, 0, rate.toFloat().coerceIn(0.5f, 2f))
      if (stream == 0) Log.w("Sfx", "non riprodotto $name") else Log.d("Sfx", "suona $name")
      if (stream != 0) synchronized(streams) {
        streams.addLast(stream)
        if (streams.size > 8) streams.removeFirst()
      }
      stream != 0
    }

    // Uscendo dall'app il suono si ferma e basta: riprenderlo a metà al rientro sembrerebbe un difetto.
    OnActivityEntersBackground { silence() }
    OnActivityEntersForeground { ownVolumeKeys() }
    OnDestroy {
      silence()
      pool?.release()
      pool = null
      ids.clear()
      ready.clear()
    }
  }
}
