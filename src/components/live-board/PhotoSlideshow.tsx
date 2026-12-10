"use client";

import React, { useEffect, useRef, useState } from "react";

const FOLDER_URL = "https://drive.google.com/drive/folders/1VXOY26pKW2WLvpjMpOB0qOdFwTXX1VIM?usp=drive_link";
const TILES = 6; // 2 x 3 grid
const TILE_SWAP_MS = 4000; // one tile changes photo every 4s
const SPOTLIGHT_EVERY_MS = 30000; // a photo goes full screen every 30s…
const SPOTLIGHT_MS = 7000; // …for 7s

const photoUrl = (id: string, w: number) => `https://drive.google.com/thumbnail?id=${id}&sz=w${w}`;

type Pending = { id: string; img: HTMLImageElement };

export const PhotoSlideshow: React.FC = () => {
  const [ready, setReady] = useState(false);
  const [tiles, setTiles] = useState<string[]>([]);
  const [spotlight, setSpotlight] = useState<string | null>(null);
  const ids = useRef<string[]>([]);
  const cursor = useRef(0);

  const nextId = () => ids.current[cursor.current++ % ids.current.length];
  // Start downloading the next photo in the background so it's cached before it's shown.
  const preload = (w: number): Pending => {
    const id = nextId();
    const img = new Image();
    img.src = photoUrl(id, w);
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
    let nextTile = preload(600);
    let nextSpot = preload(1920);
    let hide: ReturnType<typeof setTimeout>;

    const swap = setInterval(() => {
      if (isBroken(nextTile)) nextTile = preload(600);
      if (!isLoaded(nextTile)) return; // still downloading: skip this tick
      const i = slot++ % TILES;
      const id = nextTile.id;
      setTiles((t) => t.map((x, j) => (j === i ? id : x)));
      nextTile = preload(600);
    }, TILE_SWAP_MS);

    const spot = setInterval(() => {
      if (isBroken(nextSpot)) nextSpot = preload(1920);
      if (!isLoaded(nextSpot)) return; // not cached yet: try again next round
      setSpotlight(nextSpot.id);
      hide = setTimeout(() => {
        setSpotlight(null);
        nextSpot = preload(1920);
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
              // eslint-disable-next-line @next/next/no-img-element -- Drive thumbnails
              <img
                key={`${i}-${id}`}
                src={photoUrl(id, 600)}
                alt="Foto turnamen"
                className="w-full h-full min-h-0 object-cover rounded-md bg-stone-800"
                onError={() => setTiles((t) => t.map((x, j) => (j === i ? nextId() : x)))}
              />
            ))}
          </div>
        ) : (
          <p className="flex-1 flex items-center justify-center text-sm text-stone-400">Memuat foto…</p>
        )}
      </div>

      {/* Full-screen spotlight */}
      <div
        className={`fixed inset-0 z-50 bg-black flex items-center justify-center transition-opacity duration-700 ${
          spotlight ? "opacity-100" : "opacity-0 pointer-events-none"
        }`}
      >
        {spotlight && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photoUrl(spotlight, 1920)} alt="Foto turnamen" className="max-w-full max-h-full object-contain" />
        )}
      </div>

      {/* QR pinned bottom-left, above the spotlight */}
      <a
        href={FOLDER_URL}
        target="_blank"
        rel="noreferrer"
        className="fixed bottom-4 left-4 z-[60] bg-white rounded-xl p-2 shadow-lg flex flex-col items-center"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/gallery-qr.svg" alt="QR folder foto Google Drive" className="w-28 h-28" />
        <span className="text-[11px] font-bold text-stone-700 mt-1">Scan foto lengkap</span>
      </a>
    </>
  );
};
