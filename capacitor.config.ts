import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'kz.nomadfit.assistant',
  appName: 'CoachAssistant',
  webDir: 'dist',
  android: {
    allowMixedContent: true
  }
};

export default config;
