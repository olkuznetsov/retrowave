import { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { CONSOLES as ALL_CONSOLES, getGamesForConsole, canPlayOwnRom } from '../../data/consoles';
import { catalogFailed } from '../../data/catalog';
import styles from './ConsoleCarousel.module.css';
import { t, count } from '../../i18n';

// Consoles with games first (the carousel opens on one), then "play your own ROM", then coming soon
function orderConsoles() {
  const all = ALL_CONSOLES.map(c => ({ ...c, gameCount: getGamesForConsole(c.id).length, ownRom: canPlayOwnRom(c) }));
  return [
    ...all.filter(c => c.gameCount > 0),
    ...all.filter(c => c.gameCount === 0 && c.ownRom),
    ...all.filter(c => c.gameCount === 0 && !c.ownRom),
  ];
}

export default function ConsoleCarousel() {
  const CONSOLES = useMemo(() => orderConsoles(), []);
  const READY_COUNT = CONSOLES.filter(c => c.gameCount > 0).length;
  const OWN_COUNT = CONSOLES.filter(c => c.gameCount === 0 && c.ownRom).length;
  const SOON_COUNT = CONSOLES.length - READY_COUNT - OWN_COUNT;
  const [currentIndex, setCurrentIndex] = useState(0);
  const [direction, setDirection] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const navigate = useNavigate();

  const current = CONSOLES[currentIndex];
  const isReady = current.gameCount > 0 || current.ownRom;
  const prevIndex = (currentIndex - 1 + CONSOLES.length) % CONSOLES.length;
  const nextIndex = (currentIndex + 1) % CONSOLES.length;

  const enterConsole = useCallback(() => {
    if (isReady) navigate(`/console/${current.id}`);
  }, [isReady, navigate, current.id]);

  const goNext = useCallback(() => {
    setDirection(1);
    setCurrentIndex((prev) => (prev + 1) % CONSOLES.length);
  }, [CONSOLES.length]);

  const goPrev = useCallback(() => {
    setDirection(-1);
    setCurrentIndex((prev) => (prev - 1 + CONSOLES.length) % CONSOLES.length);
  }, [CONSOLES.length]);

  // Auto-rotation
  useEffect(() => {
    if (isPaused) return;
    const timer = setInterval(goNext, 5000);
    return () => clearInterval(timer);
  }, [isPaused, goNext]);

  // Keyboard navigation
  useEffect(() => {
    const handleKey = (e) => {
      if (e.key === 'ArrowLeft') goPrev();
      if (e.key === 'ArrowRight') goNext();
      if (e.key === 'Enter') enterConsole();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [goPrev, goNext, enterConsole]);

  const slideVariants = {
    enter: (dir) => ({
      x: dir > 0 ? 300 : -300,
      opacity: 0,
      scale: 0.8,
    }),
    center: {
      x: 0,
      opacity: 1,
      scale: 1,
      transition: { duration: 0.4, ease: 'easeOut' },
    },
    exit: (dir) => ({
      x: dir > 0 ? -300 : 300,
      opacity: 0,
      scale: 0.8,
      transition: { duration: 0.3, ease: 'easeIn' },
    }),
  };

  return (
    <div
      className={styles.carousel}
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
    >
      {/* Title */}
      <h1 className={styles.mainTitle}>
        {t('Choose Your Console')}
      </h1>
      <p className={styles.subtitle}>
        {catalogFailed()
          ? t("Couldn't load the game list — check your connection and refresh")
          : <>
              {t('{systems} with games', { systems: count(READY_COUNT, 'system') })}
              {OWN_COUNT > 0 && ` · ${t('{n} more with your own ROMs', { n: OWN_COUNT })}`}
              {SOON_COUNT > 0 && ` · ${t('{n} coming soon', { n: SOON_COUNT })}`}
            </>}
      </p>

      {/* Carousel Track */}
      <div className={styles.track}>
        {/* Left Arrow */}
        <button className={`${styles.arrow} ${styles.arrowLeft}`} onClick={goPrev} aria-label={t('Previous console')}>
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <polyline points="15 18 9 12 15 6" />
          </svg>
        </button>

        {/* Previous Console (peek) */}
        <div className={`${styles.peekCard} ${styles.peekLeft}`} onClick={goPrev}>
          <div className={styles.peekImageWrap}>
            <div className={styles.consolePlaceholder} style={{ borderColor: CONSOLES[prevIndex].color }}>
              <img src={CONSOLES[prevIndex].image} alt={CONSOLES[prevIndex].shortName} className={styles.consoleArtSmall} />
            </div>
          </div>
        </div>

        {/* Current Console */}
        <AnimatePresence mode="wait" custom={direction}>
          <motion.div
            key={currentIndex}
            custom={direction}
            variants={slideVariants}
            initial="enter"
            animate="center"
            exit="exit"
            className={styles.centerCard}
          >
            <div
              className={`${styles.consoleCard} ${isReady ? '' : styles.consoleCardSoon}`}
              onClick={enterConsole}
            >
              <div className={styles.consoleImageWrap}>
                <div
                  className={styles.consolePlaceholderLarge}
                  style={{
                    borderColor: current.color,
                    boxShadow: `0 0 30px ${current.color}40`,
                  }}
                >
                  <img src={current.image} alt={current.name} className={styles.consoleArt} />
                </div>
              </div>

              <div className={styles.consoleInfo}>
                <h2 className={styles.consolTitle}>{current.name}</h2>
                <div className={styles.consoleMeta}>
                  <span className={styles.year}>{current.year}</span>
                  <span className={styles.dot}>&bull;</span>
                  <span className={styles.manufacturer}>{current.manufacturer}</span>
                </div>
                <p className={styles.consoleDesc}>{t(current.description)}</p>
                {current.gameCount > 0 ? (
                  <p className={styles.gameCount}>
                    {count(current.gameCount, 'game')}
                  </p>
                ) : (
                  <span className={`${styles.soonBadge} ${current.ownRom ? styles.ownBadge : ''}`}>{current.ownRom ? t('Your own ROMs') : t('Coming soon')}</span>
                )}
              </div>

              <button
                className={`btn-ffx ${styles.enterBtn}`}
                disabled={!isReady}
                onClick={(e) => {
                  e.stopPropagation();
                  enterConsole();
                }}
              >
                {t('Enter')}
              </button>
            </div>
          </motion.div>
        </AnimatePresence>

        {/* Next Console (peek) */}
        <div className={`${styles.peekCard} ${styles.peekRight}`} onClick={goNext}>
          <div className={styles.peekImageWrap}>
            <div className={styles.consolePlaceholder} style={{ borderColor: CONSOLES[nextIndex].color }}>
              <img src={CONSOLES[nextIndex].image} alt={CONSOLES[nextIndex].shortName} className={styles.consoleArtSmall} />
            </div>
          </div>
        </div>

        {/* Right Arrow */}
        <button className={`${styles.arrow} ${styles.arrowRight}`} onClick={goNext} aria-label={t('Next console')}>
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <polyline points="9 18 15 12 9 6" />
          </svg>
        </button>
      </div>

      {/* Dot indicators */}
      <div className={styles.dots}>
        {CONSOLES.map((c, i) => (
          <button
            key={c.id}
            type="button"
            aria-label={c.name}
            aria-current={i === currentIndex ? 'true' : undefined}
            className={`${styles.dot} ${styles.dotButton} ${i === currentIndex ? styles.dotActive : ''}`}
            onClick={() => {
              setDirection(i > currentIndex ? 1 : -1);
              setCurrentIndex(i);
            }}
          />
        ))}
      </div>
    </div>
  );
}
