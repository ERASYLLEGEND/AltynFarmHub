// Leaflet.draw - это UMD-плагин: в ветке для браузера он берёт Leaflet
// из глобальной переменной. Этот модуль выставляется window.L до его загрузки.
import L from 'leaflet';

if (typeof window !== 'undefined' && !window.L) {
  window.L = L;
}

export default L;
