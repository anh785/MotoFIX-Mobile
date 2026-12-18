const fs = require('fs');
const path = require('path');

module.exports = ({ config }) => {
  const androidGoogleServices = path.join(__dirname, 'google-services.json');
  const iosGoogleServices = path.join(__dirname, 'GoogleService-Info.plist');
  const hasAndroidGoogleServices = fs.existsSync(androidGoogleServices);
  const hasIosGoogleServices = fs.existsSync(iosGoogleServices);

  const iosUrlScheme = (process.env.EXPO_PUBLIC_GOOGLE_IOS_URL_SCHEME || '').trim();
  const hasValidIosUrlScheme = iosUrlScheme.startsWith('com.googleusercontent.apps.');

  const basePlugins = Array.isArray(config.plugins) ? config.plugins.slice() : [];
  if (hasAndroidGoogleServices && hasIosGoogleServices) {
    basePlugins.push('@react-native-google-signin/google-signin');
  } else {
    basePlugins.push([
      '@react-native-google-signin/google-signin',
      {
        iosUrlScheme: hasValidIosUrlScheme
          ? iosUrlScheme
          : 'com.googleusercontent.apps.motofix-placeholder',
      },
    ]);
  }

  return {
    ...config,
    android: {
      ...config.android,
      ...(hasAndroidGoogleServices ? { googleServicesFile: './google-services.json' } : {}),
    },
    ios: {
      ...config.ios,
      ...(hasIosGoogleServices ? { googleServicesFile: './GoogleService-Info.plist' } : {}),
    },
    plugins: basePlugins,
  };
};
