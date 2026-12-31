// Config plugin para los lectores de Google (ML Kit): códigos de barras, etiquetas y quitar fondo.
const fs = require('fs');
const path = require('path');
const { withAndroidManifest, withDangerousMod } = require('expo/config-plugins');

// expo-camera y @six33/react-native-bg-removal declaran cada uno su propio valor y el manifiesto de Android no los puede
// combinar ("Manifest merger failed"). Aquí se declaran todos juntos y se marca que este valor reemplaza a los de las
// librerías. ocr = lectura de texto (expo-text-extractor).
const NOMBRE = 'com.google.mlkit.vision.DEPENDENCIES';
const MODELOS = 'barcode_ui,subject_segment,ocr';

const conModelos = (config) =>
  withAndroidManifest(config, (cfg) => {
    const manifiesto = cfg.modResults.manifest;
    manifiesto.$ = { ...manifiesto.$, 'xmlns:tools': 'http://schemas.android.com/tools' };
    const app = manifiesto.application?.[0];
    if (!app) return cfg;
    app['meta-data'] = (app['meta-data'] || []).filter((m) => m.$['android:name'] !== NOMBRE);
    app['meta-data'].push({
      $: { 'android:name': NOMBRE, 'android:value': MODELOS, 'tools:replace': 'android:value' },
    });
    return cfg;
  });

// ML Kit arma sus piezas por nombre, con el constructor sin datos. Al reducir el APK se perdía ese constructor y ningún
// lector arrancaba, sin avisar. Es la misma regla que trae expo-camera desde la 58.0.13 (expo/expo#52377).
const REGLA = '-keep class * implements com.google.firebase.components.ComponentRegistrar { void <init>(); }';

const conPiezas = (config) =>
  withDangerousMod(config, [
    'android',
    (cfg) => {
      const archivo = path.join(cfg.modRequest.platformProjectRoot, 'app', 'proguard-rules.pro');
      const reglas = fs.readFileSync(archivo, 'utf8');
      if (!reglas.includes(REGLA)) fs.writeFileSync(archivo, `${reglas.trimEnd()}\n\n# Lectores de Google (ML Kit)\n${REGLA}\n`);
      return cfg;
    },
  ]);

module.exports = (config) => conPiezas(conModelos(config));
