"use client";

import React, { useEffect, useRef, useState } from "react";
import NextImage, { getImageProps } from "next/image";

const FOLDER_URL = "https://drive.google.com/drive/folders/1VXOY26pKW2WLvpjMpOB0qOdFwTXX1VIM?usp=drive_link";
const TILES = 6; // 2 x 3 grid
const TILE_SWAP_MS = 4000; // one tile changes photo every 4s
const SPOTLIGHT_EVERY_MS = 30000; // a photo goes full screen every 30s…
const SPOTLIGHT_MS = 7000; // …for 7s

// =sN caps the longest side at N px; Google resizes + converts (HEIC -> JPEG) server-side.
// Direct lh3 URL (not drive.google.com/thumbnail): that one is an uncacheable 302 hop, this is cached 1 day.
// Big enough for a projector: 37 modules (incl. quiet zone) at ~176px ≈ 4.8px per module.
const QrCode: React.FC = () => (
  // eslint-disable-next-line @next/next/no-img-element -- static SVG
  <img src="/gallery-qr.svg" alt="QR folder foto Google Drive" className="w-44 h-44 shrink-0 bg-white" />
);

const photoUrl = (id: string, size: number) => `https://lh3.googleusercontent.com/d/${id}=s${size}`;

// Sizes over-provision ~2x the on-screen box so photos stay sharp on the projector.
const QUALITY = 90;
const TILE = { size: 1000, sizes: "(min-width: 1280px) 25vw, 100vw" };
const SPOT = { size: 2048, sizes: "100vw" };

type Pending = { id: string; img: HTMLImageElement };

export const PhotoSlideshow: React.FC = () => {
  const [ready, setReady] = useState(false);
  const [tiles, setTiles] = useState<string[]>([]);
  const [spotlight, setSpotlight] = useState<string | null>(null);
  const ids = useRef<string[]>([]);
  const cursor = useRef(0);

  const nextId = () => ids.current[cursor.current++ % ids.current.length];
  // Start downloading the next photo in the background so it's cached before it's shown.
  // Uses the same srcset/sizes next/image will render, so the browser picks the same (now cached) file.
  const preload = ({ size, sizes }: typeof TILE): Pending => {
    const id = nextId();
    const { props } = getImageProps({ src: photoUrl(id, size), alt: "", fill: true, sizes, quality: QUALITY });
    const img = new Image();
    if (props.srcSet) {
      img.sizes = sizes;
      img.srcset = props.srcSet;
    }
    img.src = props.src;
    return { id, img };
  };
  const isLoaded = (p: Pending) => p.img.complete && p.img.naturalWidth > 0;
  const isBroken = (p: Pending) => p.img.complete && p.img.naturalWidth === 0;

  // Re-fetch every 10 min so new uploads show up on the projector.
  useEffect(() => {
    const load = () =>
      fetch("/api/gallery")
        .then((r) => r.json())
        .then(({ ids: list }: { ids: string[] }) => {
          if (!list.length) return;
          ids.current = [...list].sort(() => Math.random() - 0.5);
          cursor.current = 0;
          setTiles(Array.from({ length: Math.min(TILES, list.length) }, nextId));
          setReady(true);
        })
        .catch(() => {});
    load();
    const t = setInterval(load, 10 * 60 * 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!ready) return;
    let slot = 0;
    let nextTile = preload(TILE);
    let nextSpot = preload(SPOT);
    let hide: ReturnType<typeof setTimeout>;

    const swap = setInterval(() => {
      if (isBroken(nextTile)) nextTile = preload(TILE);
      if (!isLoaded(nextTile)) return; // still downloading: skip this tick
      const i = slot++ % TILES;
      const id = nextTile.id;
      setTiles((t) => t.map((x, j) => (j === i ? id : x)));
      nextTile = preload(TILE);
    }, TILE_SWAP_MS);

    const spot = setInterval(() => {
      if (isBroken(nextSpot)) nextSpot = preload(SPOT);
      if (!isLoaded(nextSpot)) return; // not cached yet: try again next round
      setSpotlight(nextSpot.id);
      hide = setTimeout(() => {
        setSpotlight(null);
        nextSpot = preload(SPOT);
      }, SPOTLIGHT_MS);
    }, SPOTLIGHT_EVERY_MS);

    return () => {
      clearInterval(swap);
      clearInterval(spot);
      clearTimeout(hide);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- helpers only touch refs
  }, [ready]);

  return (
    <>
      <div className="flex-1 min-h-[220px] flex flex-col bg-[#141414] rounded-2xl border border-stone-200/90 shadow-[0_4px_20px_rgba(15,23,42,0.04)] overflow-hidden">
        <h2 className="px-4 py-2.5 shrink-0 text-xs sm:text-sm font-bold tracking-tight text-white flex items-center gap-1.5">
          <span className="text-[#facc15] font-black tracking-tighter">{"//"}</span>
          <span>Galeri Turnamen</span>
        </h2>
        {tiles.length ? (
          <div className="flex-1 min-h-0 grid grid-cols-2 auto-rows-fr gap-1 p-1 pt-0">
            {tiles.map((id, i) => (
              <div key={i} className="relative min-h-0 rounded-md overflow-hidden bg-stone-800">
                <NextImage
                  key={id}
                  src={photoUrl(id, TILE.size)}
                  alt="Foto turnamen"
                  fill
                  sizes={TILE.sizes}
                  quality={QUALITY}
                  preload
                  className="object-cover"
                  onError={() => setTiles((t) => t.map((x, j) => (j === i ? nextId() : x)))}
                />
              </div>
            ))}
          </div>
        ) : (
          <p className="flex-1 flex items-center justify-center text-sm text-stone-400">Memuat foto…</p>
        )}
        <a href={FOLDER_URL} target="_blank" rel="noreferrer" className="shrink-0 m-1 mt-0 flex items-center gap-3 bg-white rounded-md">
          <QrCode />
          <span className="text-base font-bold text-stone-800 leading-snug pr-3">
            Scan untuk lihat &amp; unduh semua foto
          </span>
        </a>
      </div>

      {/* Full-screen spotlight */}
      <div
        className={`fixed inset-0 z-50 bg-black flex items-center justify-center transition-opacity duration-700 ${
          spotlight ? "opacity-100" : "opacity-0 pointer-events-none"
        }`}
      >
        {spotlight && (
          <NextImage src={photoUrl(spotlight, SPOT.size)} alt="Foto turnamen" fill sizes={SPOT.sizes} quality={QUALITY} preload className="object-contain" />
        )}
        <div className="absolute bottom-4 left-4 rounded-lg overflow-hidden shadow-lg">
          <QrCode />
        </div>
      </div>
    </>
  );
};
