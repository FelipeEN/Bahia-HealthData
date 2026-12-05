/* A interface privada s? ? iniciada ap?s a verifica??o da sess?o. */
document.addEventListener("DOMContentLoaded", () => {
  window.BahiaHealthData.auth.start();
  if (window.L) {
    const map = L.map('login-map', {zoomControl:false, dragging:false, scrollWheelZoom:false, doubleClickZoom:false, attributionControl:false});
    window.addEventListener('login-visible', () => setTimeout(() => map.invalidateSize(), 0));
    fetch('/api/mapa/bahia').then(r => { if (!r.ok) throw Error(); return r.json(); }).then(geo => {
      const layer = L.geoJSON(geo, {style:{color:'#b6d9d7',weight:.5,fillColor:'#78aaa8',fillOpacity:.85}}).addTo(map);
      map.fitBounds(layer.getBounds());
      setTimeout(() => map.invalidateSize(), 100);
    }).catch(() => { document.getElementById('login-map').hidden = true; });
  }
});
