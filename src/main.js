import './boot-guard.js';
import { createApp } from 'vue';
/* 字体本地化：不再依赖 Google Fonts，断网也能保持工业风视觉 */
import '@fontsource/chakra-petch/latin-500.css';
import '@fontsource/chakra-petch/latin-600.css';
import '@fontsource/chakra-petch/latin-700.css';
import '@fontsource/ibm-plex-mono/latin-400.css';
import '@fontsource/ibm-plex-mono/latin-500.css';
import '@fontsource/ibm-plex-mono/latin-600.css';
import './styles/global.css';
import './styles/bridge.css';
import './styles/extras.css';
import App from './App.vue';

createApp(App).mount('#root');
