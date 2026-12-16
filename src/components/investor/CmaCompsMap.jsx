import React, { useEffect, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';

/*
 * Comps map for the Deal Report (and its PDF).
 * Free OpenFreeMap tiles (no key, no usage limit) instead of the Mapbox static image.
 * Subject = burgundy star, comps = numbered pins matching the table.
 * The finished map is also copied into a picture behind it, so it prints reliably.
 */

const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';

function pinEl(label, isSubject) {
  const el = document.createElement('div');
  el.style.cssText = [
    'display:flex', 'align-items:center', 'justify-content:center',
    `width:${isSubject ? 30 : 24}px`, `height:${isSubject ? 30 : 24}px`, 'border-radius:50%',
    `background:${isSubject ? '#3A1418' : '#1B130D'}`, 'color:#FAF8F4',
    `font:600 ${isSubject ? 14 : 11.5}px Inter, Montserrat, sans-serif`,
    'border:2px solid #FFFFFF', 'box-shadow:0 2px 6px rgba(27,19,13,0.35)',
    '-webkit-print-color-adjust:exact', 'print-color-adjust:exact'
  ].join(';');
  el.textContent = label;
  return el;
}

export default function CmaCompsMap({ subject, comps = [], height = 260 }) {
  const boxRef = useRef(null);
  const [snapshot, setSnapshot] = useState(null);
  const [failed, setFailed] = useState(false);

  const subLng = Number(subject?.lng);
  const subLat = Number(subject?.lat);
  const points = comps
    .slice(0, 10)
    .map((c, i) => ({ lng: Number(c.lng), lat: Number(c.lat), label: String(i + 1) }))
    .filter((p) => Number.isFinite(p.lng) && Number.isFinite(p.lat) && p.lng !== 0 && p.lat !== 0);
  const key = `${subLng},${subLat}|${points.map((p) => `${p.lng},${p.lat}`).join(';')}`;

  useEffect(() => {
    if (!boxRef.current || !Number.isFinite(subLng) || !Number.isFinite(subLat)) return undefined;
    let map;
    try {
      map = new maplibregl.Map({
        container: boxRef.current,
        style: STYLE_URL,
        center: [subLng, subLat],
        zoom: 15,
        interactive: false,
        attributionControl: { compact: true },
        preserveDrawingBuffer: true,
        canvasContextAttributes: { preserveDrawingBuffer: true }
      });
    } catch (e) {
      setFailed(true);
      return undefined;
    }

    new maplibregl.Marker({ element: pinEl('★', true) }).setLngLat([subLng, subLat]).addTo(map);
    points.forEach((p) => new maplibregl.Marker({ element: pinEl(p.label, false) }).setLngLat([p.lng, p.lat]).addTo(map));

    if (points.length) {
      const bounds = new maplibregl.LngLatBounds([subLng, subLat], [subLng, subLat]);
      points.forEach((p) => bounds.extend([p.lng, p.lat]));
      map.fitBounds(bounds, { padding: 46, maxZoom: 16, duration: 0 });
    }

    const onIdle = () => {
      try { setSnapshot(map.getCanvas().toDataURL('image/png')); } catch (e) { /* ignore */ }
    };
    map.once('idle', onIdle);
    map.on('error', () => {});

    return () => { try { map.remove(); } catch (e) { /* ignore */ } };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  if (!Number.isFinite(subLng) || !Number.isFinite(subLat) || failed) return null;

  return (
    <div
      className="avoid-break"
      style={{
        position: 'relative',
        width: '100%',
        height: `${height}px`,
        borderRadius: '8px',
        overflow: 'hidden',
        border: '1px solid rgba(52, 41, 42, 0.12)',
        marginBottom: '20px',
        backgroundColor: '#EEF0F0',
        backgroundImage: snapshot ? `url(${snapshot})` : 'none',
        backgroundSize: '100% 100%'
      }}
    >
      <div ref={boxRef} style={{ position: 'absolute', inset: 0 }} aria-label="Map of the subject property and comps" />
      <div style={{ position: 'absolute', left: '10px', top: '10px', display: 'flex', gap: '10px', alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.92)', borderRadius: '999px', padding: '4px 10px', fontSize: '10.5px', color: '#1B130D', fontFamily: 'Inter, Montserrat, sans-serif' }}>
        <span><span style={{ color: '#3A1418' }}>★</span> Subject</span>
        <span>● Comps (numbers match the table)</span>
      </div>
    </div>
  );
}
