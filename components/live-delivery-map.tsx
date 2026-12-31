import type { DeliveryLocation } from "@/lib/types";

/* Map tiles are served directly by OpenStreetMap and must not pass through image optimization. */
/* eslint-disable @next/next/no-img-element */

const columns = 4;
const rows = 3;

function tilePoint(latitude: number, longitude: number, zoom: number) {
  const scale = 2 ** zoom;
  const safeLatitude = Math.max(-85.05112878, Math.min(85.05112878, latitude));
  const radians = safeLatitude * Math.PI / 180;
  return {
    x: (longitude + 180) / 360 * scale,
    y: (1 - Math.asinh(Math.tan(radians)) / Math.PI) / 2 * scale,
  };
}

function tileUrl(zoom: number, x: number, y: number) {
  const scale = 2 ** zoom;
  const wrappedX = ((x % scale) + scale) % scale;
  if (y < 0 || y >= scale) return "";
  return `https://tile.openstreetmap.org/${zoom}/${wrappedX}/${y}.png`;
}

function position(point: { x: number; y: number }, startX: number, startY: number) {
  return {
    left: `${Math.max(1, Math.min(99, (point.x - startX) / columns * 100))}%`,
    top: `${Math.max(1, Math.min(99, (point.y - startY) / rows * 100))}%`,
  };
}

export function LiveDeliveryMap({ destination, courier, updatedAt }: {
  destination: { latitude: number | null; longitude: number | null };
  courier: DeliveryLocation | null;
  updatedAt?: string | null;
}) {
  if (destination.latitude === null || destination.longitude === null) {
    return <div className="live-map-empty">This address does not have a saved map pin. The delivery partner can still use the written address.</div>;
  }
  if (!courier) {
    return <div className="live-map-empty"><span className="live-map-pulse" />Waiting for your delivery partner’s first location update.</div>;
  }

  let zoom = 16;
  for (; zoom > 4; zoom -= 1) {
    const destinationAtZoom = tilePoint(destination.latitude, destination.longitude, zoom);
    const courierAtZoom = tilePoint(courier.latitude, courier.longitude, zoom);
    if (Math.abs(destinationAtZoom.x - courierAtZoom.x) <= columns - 0.5
      && Math.abs(destinationAtZoom.y - courierAtZoom.y) <= rows - 0.5) break;
  }
  const destinationPoint = tilePoint(destination.latitude, destination.longitude, zoom);
  const courierPoint = tilePoint(courier.latitude, courier.longitude, zoom);
  const centerX = (destinationPoint.x + courierPoint.x) / 2;
  const centerY = (destinationPoint.y + courierPoint.y) / 2;
  const startX = Math.floor(centerX - columns / 2);
  const startY = Math.floor(centerY - rows / 2);
  const destinationPosition = position(destinationPoint, startX, startY);
  const courierPosition = position(courierPoint, startX, startY);
  const updateTime = updatedAt ? new Date(updatedAt) : new Date();
  const isFresh = Date.now() - updateTime.getTime() < 60000;
  const lastUpdate = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }).format(updateTime);
  const mapUrl = `https://www.google.com/maps/dir/?api=1&origin=${courier.latitude},${courier.longitude}&destination=${destination.latitude},${destination.longitude}`;

  return <div className="live-map-card">
    <div className="live-map-heading"><span>{isFresh && <i className="live-map-pulse" />}{isFresh ? "Live courier location" : "Last courier location"}</span><small>Updated {lastUpdate}</small></div>
    <div className="live-map-canvas" role="img" aria-label="Map showing the delivery partner and your delivery address">
      <div className="live-map-tiles">
        {Array.from({ length: columns * rows }, (_, index) => {
          const x = startX + index % columns;
          const y = startY + Math.floor(index / columns);
          const src = tileUrl(zoom, x, y);
          return src ? <img key={`${x}-${y}`} src={src} alt="" draggable={false} /> : <span key={`${x}-${y}`} />;
        })}
      </div>
      <svg className="live-map-route" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <line x1={Number.parseFloat(courierPosition.left)} y1={Number.parseFloat(courierPosition.top)} x2={Number.parseFloat(destinationPosition.left)} y2={Number.parseFloat(destinationPosition.top)} />
      </svg>
      <span className="live-map-marker courier" style={courierPosition} aria-hidden="true">🚴</span>
      <span className="live-map-marker destination" style={destinationPosition} aria-hidden="true">⌂</span>
      <span className="live-map-label courier-label" style={{ left: courierPosition.left, top: courierPosition.top }}>Courier</span>
      <span className="live-map-label destination-label" style={{ left: destinationPosition.left, top: destinationPosition.top }}>You</span>
    </div>
    <div className="live-map-footer"><span>Map data © OpenStreetMap contributors</span><a href={mapUrl} target="_blank" rel="noreferrer">Directions ↗</a></div>
  </div>;
}
