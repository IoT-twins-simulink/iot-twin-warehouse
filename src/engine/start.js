/* 场景引擎入口：按原 index.html 的 <script> 顺序导入全部模块。
 * ESM 的求值顺序 = import 声明顺序，与原全局脚本的执行顺序完全一致。
 * 由 App.vue 在 HUD DOM 挂载后（onMounted）动态 import()，保证模块初始化时能找到各面板节点。 */
import './namespace.js';
import './textures.js';
import './common.js';
import './lighting.js';
import './devices.js';
import './sprites.js';
import './environment.js';
import './interior.js';
import './machine.js';
import './dashboard.js';
import './entities.js';
import './installer.js';
import './iotlink.js';
import './realtex.js';
import './main.js';
