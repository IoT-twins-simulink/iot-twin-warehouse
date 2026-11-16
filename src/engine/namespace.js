/* WH 命名空间：所有场景模块共享的状态/工具挂载点。
 * 仍同步挂到 window.WH，方便浏览器控制台调试与旧代码里的 window.WH 引用。 */
export const WH = (window.WH = window.WH || {});
