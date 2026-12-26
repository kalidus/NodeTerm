/** Carga ordenada del CSS de la animación activa. Generado al partir animated-themes.css. */

const pending = new Map();
function loadOnce(key, loader) {
  if (!pending.has(key)) {
    pending.set(key, loader().catch((err) => { pending.delete(key); throw err; }));
  }
  return pending.get(key);
}

const LOADERS = {
  'shared-0': () => import('../styles/components/animated-themes/shared-0.css'),
  'space-station-0': () => import('../styles/components/animated-themes/space-station-0.css'),
  'shared-1': () => import('../styles/components/animated-themes/shared-1.css'),
  'terminal-hacker-1': () => import('../styles/components/animated-themes/terminal-hacker-1.css'),
  'cyberpunk-1': () => import('../styles/components/animated-themes/cyberpunk-1.css'),
  'shared-2': () => import('../styles/components/animated-themes/shared-2.css'),
  'matrix-2': () => import('../styles/components/animated-themes/matrix-2.css'),
  'matrix-blue-2': () => import('../styles/components/animated-themes/matrix-blue-2.css'),
  'quantum-flux-2': () => import('../styles/components/animated-themes/quantum-flux-2.css'),
  'holographic-2': () => import('../styles/components/animated-themes/holographic-2.css'),
  'cyber-grid-2': () => import('../styles/components/animated-themes/cyber-grid-2.css'),
  'neon-aurora-2': () => import('../styles/components/animated-themes/neon-aurora-2.css'),
  'plasma-2': () => import('../styles/components/animated-themes/plasma-2.css'),
  'space-station-2': () => import('../styles/components/animated-themes/space-station-2.css'),
  'terminal-hacker-2': () => import('../styles/components/animated-themes/terminal-hacker-2.css'),
  'cyberpunk-2': () => import('../styles/components/animated-themes/cyberpunk-2.css'),
  'meteor-shower-2': () => import('../styles/components/animated-themes/meteor-shower-2.css'),
  'fire-storm-2': () => import('../styles/components/animated-themes/fire-storm-2.css'),
  'emerald-rain-2': () => import('../styles/components/animated-themes/emerald-rain-2.css'),
  'purple-nebula-2': () => import('../styles/components/animated-themes/purple-nebula-2.css'),
  'golden-galaxy-2': () => import('../styles/components/animated-themes/golden-galaxy-2.css'),
  'crimson-comet-2': () => import('../styles/components/animated-themes/crimson-comet-2.css'),
  'arctic-aurora-2': () => import('../styles/components/animated-themes/arctic-aurora-2.css'),
  'cosmic-storm-2': () => import('../styles/components/animated-themes/cosmic-storm-2.css'),
  'solar-flare-2': () => import('../styles/components/animated-themes/solar-flare-2.css'),
  'shared-3': () => import('../styles/components/animated-themes/shared-3.css'),
  'quantum-flux-3': () => import('../styles/components/animated-themes/quantum-flux-3.css'),
  'holographic-3': () => import('../styles/components/animated-themes/holographic-3.css'),
  'cyber-grid-3': () => import('../styles/components/animated-themes/cyber-grid-3.css'),
  'neon-aurora-3': () => import('../styles/components/animated-themes/neon-aurora-3.css'),
  'plasma-3': () => import('../styles/components/animated-themes/plasma-3.css'),
  'shared-4': () => import('../styles/components/animated-themes/shared-4.css'),
  'space-station-4': () => import('../styles/components/animated-themes/space-station-4.css'),
  'terminal-hacker-4': () => import('../styles/components/animated-themes/terminal-hacker-4.css'),
  'cyberpunk-4': () => import('../styles/components/animated-themes/cyberpunk-4.css'),
  'matrix-4': () => import('../styles/components/animated-themes/matrix-4.css'),
  'quantum-flux-4': () => import('../styles/components/animated-themes/quantum-flux-4.css'),
  'holographic-4': () => import('../styles/components/animated-themes/holographic-4.css'),
  'cyber-grid-4': () => import('../styles/components/animated-themes/cyber-grid-4.css'),
  'neon-aurora-4': () => import('../styles/components/animated-themes/neon-aurora-4.css'),
  'plasma-4': () => import('../styles/components/animated-themes/plasma-4.css'),
  'shared-5': () => import('../styles/components/animated-themes/shared-5.css'),
  'fire-storm-5': () => import('../styles/components/animated-themes/fire-storm-5.css'),
  'emerald-rain-5': () => import('../styles/components/animated-themes/emerald-rain-5.css'),
  'purple-nebula-5': () => import('../styles/components/animated-themes/purple-nebula-5.css'),
  'golden-galaxy-5': () => import('../styles/components/animated-themes/golden-galaxy-5.css'),
  'crimson-comet-5': () => import('../styles/components/animated-themes/crimson-comet-5.css'),
  'arctic-aurora-5': () => import('../styles/components/animated-themes/arctic-aurora-5.css'),
  'cosmic-storm-5': () => import('../styles/components/animated-themes/cosmic-storm-5.css'),
  'solar-flare-5': () => import('../styles/components/animated-themes/solar-flare-5.css'),
  'winter-snowfall-5': () => import('../styles/components/animated-themes/winter-snowfall-5.css'),
  'thunderstorm-5': () => import('../styles/components/animated-themes/thunderstorm-5.css'),
  'desert-storm-5': () => import('../styles/components/animated-themes/desert-storm-5.css'),
  'fireflies-5': () => import('../styles/components/animated-themes/fireflies-5.css'),
  'sunset-clouds-5': () => import('../styles/components/animated-themes/sunset-clouds-5.css'),
  'autumn-leaves-5': () => import('../styles/components/animated-themes/autumn-leaves-5.css'),
  'cherry-blossoms-5': () => import('../styles/components/animated-themes/cherry-blossoms-5.css'),
  'ocean-waves-5': () => import('../styles/components/animated-themes/ocean-waves-5.css'),
  'forest-mist-5': () => import('../styles/components/animated-themes/forest-mist-5.css')
};

const STEPS = [
  {
    "type": "shared",
    "file": "shared-0",
    "marker": "nt-anim-shared-0"
  },
  {
    "type": "anim",
    "files": {
      "space-station": {
        "file": "space-station-0",
        "marker": "nt-anim-space-station-0"
      }
    }
  },
  {
    "type": "shared",
    "file": "shared-1",
    "marker": "nt-anim-shared-1"
  },
  {
    "type": "anim",
    "files": {
      "terminal-hacker": {
        "file": "terminal-hacker-1",
        "marker": "nt-anim-terminal-hacker-1"
      },
      "cyberpunk": {
        "file": "cyberpunk-1",
        "marker": "nt-anim-cyberpunk-1"
      }
    }
  },
  {
    "type": "shared",
    "file": "shared-2",
    "marker": "nt-anim-shared-2"
  },
  {
    "type": "anim",
    "files": {
      "matrix": {
        "file": "matrix-2",
        "marker": "nt-anim-matrix-2"
      },
      "matrix-blue": {
        "file": "matrix-blue-2",
        "marker": "nt-anim-matrix-blue-2"
      },
      "quantum-flux": {
        "file": "quantum-flux-2",
        "marker": "nt-anim-quantum-flux-2"
      },
      "holographic": {
        "file": "holographic-2",
        "marker": "nt-anim-holographic-2"
      },
      "cyber-grid": {
        "file": "cyber-grid-2",
        "marker": "nt-anim-cyber-grid-2"
      },
      "neon-aurora": {
        "file": "neon-aurora-2",
        "marker": "nt-anim-neon-aurora-2"
      },
      "plasma": {
        "file": "plasma-2",
        "marker": "nt-anim-plasma-2"
      },
      "space-station": {
        "file": "space-station-2",
        "marker": "nt-anim-space-station-2"
      },
      "terminal-hacker": {
        "file": "terminal-hacker-2",
        "marker": "nt-anim-terminal-hacker-2"
      },
      "cyberpunk": {
        "file": "cyberpunk-2",
        "marker": "nt-anim-cyberpunk-2"
      },
      "meteor-shower": {
        "file": "meteor-shower-2",
        "marker": "nt-anim-meteor-shower-2"
      },
      "fire-storm": {
        "file": "fire-storm-2",
        "marker": "nt-anim-fire-storm-2"
      },
      "emerald-rain": {
        "file": "emerald-rain-2",
        "marker": "nt-anim-emerald-rain-2"
      },
      "purple-nebula": {
        "file": "purple-nebula-2",
        "marker": "nt-anim-purple-nebula-2"
      },
      "golden-galaxy": {
        "file": "golden-galaxy-2",
        "marker": "nt-anim-golden-galaxy-2"
      },
      "crimson-comet": {
        "file": "crimson-comet-2",
        "marker": "nt-anim-crimson-comet-2"
      },
      "arctic-aurora": {
        "file": "arctic-aurora-2",
        "marker": "nt-anim-arctic-aurora-2"
      },
      "cosmic-storm": {
        "file": "cosmic-storm-2",
        "marker": "nt-anim-cosmic-storm-2"
      },
      "solar-flare": {
        "file": "solar-flare-2",
        "marker": "nt-anim-solar-flare-2"
      }
    }
  },
  {
    "type": "shared",
    "file": "shared-3",
    "marker": "nt-anim-shared-3"
  },
  {
    "type": "anim",
    "files": {
      "quantum-flux": {
        "file": "quantum-flux-3",
        "marker": "nt-anim-quantum-flux-3"
      },
      "holographic": {
        "file": "holographic-3",
        "marker": "nt-anim-holographic-3"
      },
      "cyber-grid": {
        "file": "cyber-grid-3",
        "marker": "nt-anim-cyber-grid-3"
      },
      "neon-aurora": {
        "file": "neon-aurora-3",
        "marker": "nt-anim-neon-aurora-3"
      },
      "plasma": {
        "file": "plasma-3",
        "marker": "nt-anim-plasma-3"
      }
    }
  },
  {
    "type": "shared",
    "file": "shared-4",
    "marker": "nt-anim-shared-4"
  },
  {
    "type": "anim",
    "files": {
      "space-station": {
        "file": "space-station-4",
        "marker": "nt-anim-space-station-4"
      },
      "terminal-hacker": {
        "file": "terminal-hacker-4",
        "marker": "nt-anim-terminal-hacker-4"
      },
      "cyberpunk": {
        "file": "cyberpunk-4",
        "marker": "nt-anim-cyberpunk-4"
      },
      "matrix": {
        "file": "matrix-4",
        "marker": "nt-anim-matrix-4"
      },
      "quantum-flux": {
        "file": "quantum-flux-4",
        "marker": "nt-anim-quantum-flux-4"
      },
      "holographic": {
        "file": "holographic-4",
        "marker": "nt-anim-holographic-4"
      },
      "cyber-grid": {
        "file": "cyber-grid-4",
        "marker": "nt-anim-cyber-grid-4"
      },
      "neon-aurora": {
        "file": "neon-aurora-4",
        "marker": "nt-anim-neon-aurora-4"
      },
      "plasma": {
        "file": "plasma-4",
        "marker": "nt-anim-plasma-4"
      }
    }
  },
  {
    "type": "shared",
    "file": "shared-5",
    "marker": "nt-anim-shared-5"
  },
  {
    "type": "anim",
    "files": {
      "fire-storm": {
        "file": "fire-storm-5",
        "marker": "nt-anim-fire-storm-5"
      },
      "emerald-rain": {
        "file": "emerald-rain-5",
        "marker": "nt-anim-emerald-rain-5"
      },
      "purple-nebula": {
        "file": "purple-nebula-5",
        "marker": "nt-anim-purple-nebula-5"
      },
      "golden-galaxy": {
        "file": "golden-galaxy-5",
        "marker": "nt-anim-golden-galaxy-5"
      },
      "crimson-comet": {
        "file": "crimson-comet-5",
        "marker": "nt-anim-crimson-comet-5"
      },
      "arctic-aurora": {
        "file": "arctic-aurora-5",
        "marker": "nt-anim-arctic-aurora-5"
      },
      "cosmic-storm": {
        "file": "cosmic-storm-5",
        "marker": "nt-anim-cosmic-storm-5"
      },
      "solar-flare": {
        "file": "solar-flare-5",
        "marker": "nt-anim-solar-flare-5"
      },
      "winter-snowfall": {
        "file": "winter-snowfall-5",
        "marker": "nt-anim-winter-snowfall-5"
      },
      "thunderstorm": {
        "file": "thunderstorm-5",
        "marker": "nt-anim-thunderstorm-5"
      },
      "desert-storm": {
        "file": "desert-storm-5",
        "marker": "nt-anim-desert-storm-5"
      },
      "fireflies": {
        "file": "fireflies-5",
        "marker": "nt-anim-fireflies-5"
      },
      "sunset-clouds": {
        "file": "sunset-clouds-5",
        "marker": "nt-anim-sunset-clouds-5"
      },
      "autumn-leaves": {
        "file": "autumn-leaves-5",
        "marker": "nt-anim-autumn-leaves-5"
      },
      "cherry-blossoms": {
        "file": "cherry-blossoms-5",
        "marker": "nt-anim-cherry-blossoms-5"
      },
      "ocean-waves": {
        "file": "ocean-waves-5",
        "marker": "nt-anim-ocean-waves-5"
      },
      "forest-mist": {
        "file": "forest-mist-5",
        "marker": "nt-anim-forest-mist-5"
      }
    }
  }
];

function orderMarkers(markers) {
  if (typeof document === 'undefined') return;
  for (const marker of markers) {
    const tag = [...document.querySelectorAll('style')].find((style) => style.textContent && style.textContent.includes(marker));
    if (tag) document.head.appendChild(tag);
  }
}

export function animationCssIds() {
  const ids = new Set();
  for (const step of STEPS) {
    if (step.type === 'anim') Object.keys(step.files).forEach((id) => ids.add(id));
  }
  return [...ids];
}

export async function loadAnimatedThemeCss(animationType) {
  const id = typeof animationType === 'string' ? animationType : '';
  const markers = [];
  for (const step of STEPS) {
    if (step.type === 'shared') {
      await loadOnce(step.file, LOADERS[step.file]);
      markers.push('--' + step.marker);
      continue;
    }
    const file = step.files[id];
    if (!file) continue;
    await loadOnce(file.file, LOADERS[file.file]);
    markers.push('--' + file.marker);
  }
  orderMarkers(markers);
  return id;
}
