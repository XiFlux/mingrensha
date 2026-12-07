export function canLeaveEditor(): boolean {
  return !document.querySelector('[data-workbench-dirty="true"]') || window.confirm('当前表单有尚未保存的修改。离开并放弃这些修改？');
}
