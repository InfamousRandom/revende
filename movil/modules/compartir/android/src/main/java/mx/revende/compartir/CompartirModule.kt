package mx.revende.compartir

import android.content.ClipData
import android.content.Intent
import android.net.Uri
import androidx.core.content.FileProvider
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

/**
 * El menú de compartir de Android con varias fotos y un texto. expo-sharing solo manda un archivo y sin texto; de ahí se usa el
 * permiso para prestar los archivos de la app (SharingFileProvider).
 */
class CompartirModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("Compartir")

    AsyncFunction("compartir") { archivos: List<String>, texto: String, titulo: String ->
      val contexto = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      val uris = ArrayList<Uri>()
      for (archivo in archivos) {
        val ruta = requireNotNull(Uri.parse(archivo).path) { "Archivo sin ruta" }
        uris.add(FileProvider.getUriForFile(contexto, "${contexto.packageName}.SharingFileProvider", File(ruta)))
      }

      val envio = Intent(if (uris.size > 1) Intent.ACTION_SEND_MULTIPLE else Intent.ACTION_SEND)
      envio.type = if (uris.isEmpty()) "text/plain" else "image/*"
      envio.putExtra(Intent.EXTRA_TEXT, texto)
      envio.putExtra(Intent.EXTRA_SUBJECT, titulo)
      if (uris.size > 1) {
        envio.putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris)
      } else if (uris.size == 1) {
        envio.putExtra(Intent.EXTRA_STREAM, uris[0])
      }
      if (uris.isNotEmpty()) {
        // Con esto la app que se elija puede leer las fotos, y nadie más.
        val prestadas = ClipData.newUri(contexto.contentResolver, titulo, uris[0])
        for (i in 1 until uris.size) prestadas.addItem(ClipData.Item(uris[i]))
        envio.clipData = prestadas
        envio.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      }
      appContext.throwingActivity.startActivity(Intent.createChooser(envio, titulo))
    }
  }
}
