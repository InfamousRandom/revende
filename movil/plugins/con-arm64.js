// Config plugin: el APK se compila solo para celulares de 64 bits (arm64-v8a), como el de Pablo. Con los cuatro tipos que
// trae Android pesaba 160 MB y tardaba más de media hora.
const { withGradleProperties } = require('expo/config-plugins');

const NOMBRE = 'reactNativeArchitectures';

module.exports = (config) =>
  withGradleProperties(config, (cfg) => {
    cfg.modResults = cfg.modResults.filter((p) => p.key !== NOMBRE);
    cfg.modResults.push({ type: 'property', key: NOMBRE, value: 'arm64-v8a' });
    return cfg;
  });
