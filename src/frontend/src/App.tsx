import { useEffect, useState } from 'react';
import RacerGame from './game/RacerGame';

type MenuCard = {
  key: string;
  title: string;
  description: string;
  cta: string;
};

type MenuResponse = {
  title: string;
  subtitle: string;
  version: string;
  cards: MenuCard[];
};

const defaultMenu: MenuResponse = {
  title: 'Paradox: Echoes',
  subtitle: 'A lightweight anime-inspired action RPG prototype',
  version: '0.1.0-alpha',
  cards: [
    {
      key: 'play',
      title: 'Enter World',
      description: 'Jump into a starter district and complete your first combat tutorial.',
      cta: 'Play'
    }
  ]
};

export default function App() {
  const [menu, setMenu] = useState<MenuResponse>(defaultMenu);
  const [mode, setMode] = useState<'menu' | 'play'>('menu');

  useEffect(() => {
    fetch('http://localhost:5029/api/menu')
      .then((response) => response.json())
      .then((data: MenuResponse) => setMenu(data))
      .catch(() => {
        // Intentionally silent: local fallback keeps UI usable if API is offline.
      });
  }, []);

  if (mode === 'play') {
    return <RacerGame onExit={() => setMode('menu')} />;
  }

  return (
    <main className="menu-shell">
      <header>
        <p className="badge">{menu.version}</p>
        <h1>{menu.title}</h1>
        <p className="subtitle">{menu.subtitle}</p>
      </header>

      <section className="card-grid" aria-label="Game menu options">
        {menu.cards.map((card) => (
          <article className="menu-card" key={card.key}>
            <h2>{card.title}</h2>
            <p>{card.description}</p>
            <button type="button" onClick={() => (card.key === 'play' ? setMode('play') : null)}>
              {card.cta}
            </button>
          </article>
        ))}
      </section>
    </main>
  );
}
