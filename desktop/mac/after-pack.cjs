// Electron's stock Info.plist asks for the camera, microphone and Bluetooth, and allows unencrypted addresses. This app needs none of it. Runs before signing.
const { execFileSync } = require('node:child_process'), path = require('node:path');
module.exports = ({ appOutDir, packager }) => {
  const plist = path.join(appOutDir, `${packager.appInfo.productFilename}.app`, 'Contents/Info.plist');
  for (const k of ['NSCameraUsageDescription', 'NSMicrophoneUsageDescription', 'NSAudioCaptureUsageDescription', 'NSBluetoothAlwaysUsageDescription', 'NSBluetoothPeripheralUsageDescription', 'NSAppTransportSecurity']) try { execFileSync('plutil', ['-remove', k, plist], { stdio: 'ignore' }); } catch { /* it wasn't there */ }
  if (/UsageDescription|ArbitraryLoads/.test(execFileSync('plutil', ['-p', plist], { encoding: 'utf8' }))) throw new Error('Info.plist still asks for something');
};
