"use client";

import Image, { getImageProps } from "next/image";
import { preload } from "react-dom";
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ABOUT_SLIDES, type AboutSlide } from "@/lib/data/about";

const sizes = "(width < 40rem) 26vw, 224px";

// Fetch the neighbouring pictures early so the arrows change them without a blank frame.
function warm(slide: AboutSlide) {
  if (slide.video) return preload(slide.image, { as: "image", fetchPriority: "low" });
  const { props } = getImageProps({ src: slide.image, alt: "", fill: true, sizes });
  preload(props.src, { as: "image", imageSrcSet: props.srcSet, imageSizes: props.sizes, fetchPriority: "low" });
}

interface AboutChannelProps {
  /** The channel is on screen and the TV is on. Clips only play then. */
  active: boolean;
  reduced: boolean;
  onFlip: () => void;
}

export function AboutChannel({ active, reduced, onFlip }: AboutChannelProps) {
  const [index, setIndex] = useState(0);
  // Clips play on their own unless the visitor prefers less motion or pauses them.
  const [wantsPlay, setWantsPlay] = useState<boolean>();
  const clip = useRef<HTMLVideoElement>(null);
  const count = ABOUT_SLIDES.length;
  const slide = ABOUT_SLIDES[index];
  const previous = (index + count - 1) % count;
  const next = (index + 1) % count;
  const autoplay = wantsPlay ?? !reduced;
  const playing = autoplay && active;

  useEffect(() => {
    const video = clip.current;
    if (!video) return;
    if (!playing) return video.pause();
    video.play().catch((error: unknown) => {
      // A refused play leaves the poster up, so offer Play instead of Pause.
      if (error instanceof DOMException && error.name === "NotAllowedError") setWantsPlay(false);
    });
  }, [playing, slide]);

  useEffect(() => {
    if (!active) return;
    warm(ABOUT_SLIDES[next]);
    warm(ABOUT_SLIDES[previous]);
  }, [active, next, previous]);

  function show(position: number) {
    setIndex(position);
    onFlip();
  }

  return (
    <div className="tv-album">
      <div key={slide.id} className="tv-photo" data-focus={slide.focus}>
        {slide.video ? (
          <video
            ref={clip} src={slide.video} poster={slide.image} aria-label={slide.alt}
            muted loop playsInline preload="none"
          />
        ) : (
          <Image src={slide.image} alt={slide.alt} fill sizes={sizes} draggable={false} />
        )}
        {slide.video && (
          <div className="tv-clip-control">
            <Button
              type="button" variant="screen" size="icon-lg"
              aria-label={autoplay ? "Pause clip" : "Play clip"}
              onClick={() => setWantsPlay(!autoplay)}
            >
              {autoplay ? <Pause fill="currentColor" aria-hidden="true" /> : <Play fill="currentColor" aria-hidden="true" />}
            </Button>
          </div>
        )}
      </div>
      <div className="tv-album-text">
        <h2 className="tv-kicker">When I’m AFK</h2>
        <div aria-live="polite" aria-atomic="true">
          <div key={slide.id} className="tv-caption">
            <p className="tv-caption-title">{slide.title}</p>
            <p className="tv-caption-detail">{slide.detail}</p>
            <p className="sr-only">Photo {index + 1} of {count}</p>
          </div>
        </div>
        <div className="tv-pager">
          <Button type="button" variant="screen" size="icon-lg" aria-label="Previous photo" onClick={() => show(previous)}>
            <ChevronLeft aria-hidden="true" />
          </Button>
          <p aria-hidden="true">{index + 1} / {count}</p>
          <Button type="button" variant="screen" size="icon-lg" aria-label="Next photo" onClick={() => show(next)}>
            <ChevronRight aria-hidden="true" />
          </Button>
        </div>
      </div>
    </div>
  );
}
