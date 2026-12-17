/**
 * Editable Homepage Content — Florencia Nuñez
 *
 * Edit any copy, "Currently…" lines, spec sheet items, series numbers,
 * portrait/inspiration image paths, or links here without touching layout JSX.
 */

export const HOME_CONTENT = {
  seo: {
    title: 'Florencia Nuñez · Design direction for homes and development, Broward County',
    description:
      'Interior design and property vision in Broward County, Florida. Florencia Nuñez turns an idea into one clear direction for the space, the budget and the value after.',
    ogTitle: 'Florencia Nuñez · Design direction for homes and development',
    ogDescription:
      'Interior design and property vision in Broward County, Florida. One clear direction for the space, the budget and the value after.',
    ogImage: '/images/florencia/portrait.jpg',
    ogType: 'website'
  },

  // Quiet-luxury homepage (thin type, full-bleed photo, brown intro band)
  quiet: {
    note: 'Interior design & real estate · Broward County, Florida',
    wordmarkName: 'Florencia Nuñez',
    wordmarkSub: 'Design · Real estate',
    heroImage: {
      src: '/images/inspiration/stucco-and-shadow.webp',
      alt: 'Cream stucco villa with stone balconies and palm shadows in South Florida light'
    },
    heroTitle: 'Design direction for homes and the people who build them',
    heroFact: 'Broward County, Florida · Interiors, renovations and development',
    heroCta: { label: 'Book a design consult', href: '/?route=contact', route: 'contact' },
    heroLink: { label: 'See the work', href: '#offer', targetId: 'offer' },
    band: {
      title: 'Florencia Nuñez',
      subtitle: 'Every space, read twice',
      intro:
        'I can usually see where a space wants to go before anything is moved. When a room isn’t working, I feel the visual noise first, then I find what’s causing it. Then I run the numbers, because a beautiful plan still has to work for the house and the budget.',
      cta: { label: 'See what I offer', href: '#offer', targetId: 'offer' }
    },
    work: {
      label: 'The work · Study no. 1',
      title: 'Design it. Then run the numbers.',
      image: {
        src: '/images/inspiration/pool-pavilion.webp',
        alt: 'Teak daybeds, an ivory umbrella and a calm courtyard pool framed by palms'
      },
      cta: { label: 'See the full study', href: '/news', route: 'news' }
    },
    howIWork: {
      title: 'How I work',
      intro:
        'I read a space two ways: first for how it feels at four in the afternoon, then for what the sales, the condition and the renovation scope will support.',
      tags: ['Light · proportion · flow', 'Comps · $/sf · condition', 'Materials · color · light', 'Budget · value after']
    },
    about: {
      title: 'I’m Florencia',
      intro:
        'I still notice the light in a room before anything else. My husband and I run a residential roofing company in South Florida, so I know how projects get built, what they cost and where they go off track. I’m completing my interior design certification, and as our family moves into development, I’m taking on real estate acquisitions.',
      items: [
        { label: 'Based in', value: 'Broward County, Florida' },
        { label: 'Thinks in', value: 'Floor plans, daylight, type and price per square foot' },
        { label: 'Currently', value: 'Studying the 1950s to 1970s CBS ranch houses of Broward County, and leading acquisitions as we move into development' },
        { label: 'Believes', value: 'A space should move you at the doorway and still make sense in a spreadsheet.' }
      ],
      cta: { label: 'Start a conversation', href: '/?route=contact', route: 'contact' }
    },
    journal: {
      title: 'From the journal',
      allLabel: 'All entries',
      empty: 'New notes on design and real estate are on the way.',
      categories: ['DESIGN', 'REAL ESTATE', 'LEARNING']
    },
    closing: {
      title: 'Have an idea for a home or a property?',
      text: 'Tell me where you want it to go. I’ll tell you honestly what I see.',
      cta: { label: 'Start a conversation', href: '/?route=contact', route: 'contact' },
      letterTitle: 'One space. One number. One note.',
      letterText: 'A short note when I have something worth your time.'
    },
    footer: {
      tagline: 'Interior design and real estate · Broward County, Florida',
      credits: 'Photos: Sarah Roman, Sydney Resnik, Micaela Rosales'
    },
    offer: {
      heading: 'You have an idea. I’ll help you see where it goes.',
      intro:
        'Most projects start with a feeling and a folder of saved photos. I turn that into one clear direction: what stays, what changes, what it will cost and what it adds to the home.',
      items: [
        {
          title: 'Interior design',
          audience: 'For homeowners',
          text: 'A clear plan for one room or the whole house, covering layout, materials, color and light, with a budget you can build from.',
          image: {
            src: '/images/inspiration/timber-atrium.webp',
            alt: 'Sunlit lounge with a curved linen sofa, timber slat walls and a skylight'
          },
          cta: { label: 'Book a design consult', href: '/?route=contact', route: 'contact' }
        },
        {
          title: 'Design for investors and development',
          audience: 'For investors and small builders',
          text: 'Before you buy, I show what a property can become and whether the numbers support it, from comparable sales to renovation scope and value after.',
          image: {
            src: '/images/inspiration/the-blush-door.webp',
            alt: 'Blush townhouse facade with a dark green front door and potted plants'
          },
          cta: { label: 'Talk about a property', href: '/?route=contact', route: 'contact' }
        }
      ],
      note: 'I also design brands and websites for interior designers and real estate professionals, a few projects each season.'
    }
  },

  marquee: {
    items: [
      { text: 'Half mood board, half spreadsheet', variant: 'body' },
      { text: 'FLORENCIA NUÑEZ', variant: 'caps' },
      { text: 'Every space, read twice', variant: 'script' }
    ]
  },

  header: {
    wordmark: 'Florencia',
    wordmarkPeriod: '.',
    nav: [
      { label: 'What I offer', href: '#offer', targetId: 'offer' },
      { label: 'The work', href: '#work', targetId: 'work' },
      { label: 'About', href: '#about', targetId: 'about' },
      { label: 'Journal', href: '#journal', targetId: 'journal' },
      { label: 'Contact', href: '/?route=contact', route: 'contact' }
    ],
    login: {
      label: 'LOG IN',
      href: '/login',
      route: 'login'
    },
    studio: {
      label: 'STUDIO →',
      href: '/admin',
      route: 'admin'
    }
  },

  hero: {
    monoLabel: 'DESIGNER / ANALYST / BROWARD COUNTY, FL',
    headingLine1: 'An eye for beauty.',
    headingLine2Italic: 'A mind for the numbers.',
    intro:
      'I’m Florencia Nuñez — a brand and spatial designer studying South Florida residential real estate from both sides of the table. Before I fall in love with the light in a room, I check what the block actually traded for.',
    primaryCta: {
      label: 'SEE HOW I THINK →',
      href: '#design',
      targetId: 'design'
    },
    secondaryCta: {
      label: 'READ THE JOURNAL',
      href: '#journal',
      targetId: 'journal'
    },
    portrait: {
      src: '/images/florencia/portrait.jpg',
      alt: 'Portrait of Florencia Nuñez, designer and real estate analyst in Broward County, South Florida',
      placeholderMono: 'PORTRAIT · PENDING FRAME',
      placeholderPath: 'public/images/florencia/portrait.jpg',
      figureCaption: 'fig. 01 — the designer',
      annotations: {
        scriptNote: 'warm light',
        pricePerSqftTag: '$/sf · 279',
        paletteTag: 'palette · #3A1418',
        paletteHex: '#3A1418'
      }
    }
  },

  readTwice: {
    eyebrow: 'DUAL LENS · 01',
    headingLine1: 'I read a space',
    headingLine2Italic: 'two ways.',
    subtitle:
      'First for how it feels at four in the afternoon. Then for what the sales, the condition and the renovation scope will support.',
    image: {
      src: '/images/inspiration/timber-atrium.webp',
      alt: 'Sunlit indoor-outdoor lounge with curved oat linen sectional, vertical timber slat walls, skylight, and low oak tables',
      caption: 'fig. 02 — one room, two readings'
    },
    eye: {
      heading: 'the eye',
      tag: 'SENSIBILITY',
      items: [
        {
          title: 'Light',
          line: 'Where the morning and afternoon sun land before a single lamp is on.'
        },
        {
          title: 'Proportion',
          line: 'Ceiling height, window rhythm, and whether a room feels open without moving a wall.'
        },
        {
          title: 'Materials',
          line: 'Limewash, warm timber, unlacquered brass and stone that age well.'
        },
        {
          title: 'Flow',
          line: 'A clear line of sight from the front door out to the garden.'
        }
      ]
    },
    mind: {
      heading: 'the mind',
      tag: 'UNDERWRITING',
      items: [
        {
          title: 'Comps',
          line: 'Verified arm’s-length sales within half a mile, weighted by how recent they are and their condition.'
        },
        {
          title: '$ / sf',
          line: 'Price per living square foot, compared with the neighborhood median once the outliers are removed.'
        },
        {
          title: 'Rehab',
          line: 'Scope priced line by line with real trade costs, before anyone falls for the finishes.'
        },
        {
          title: 'After-value',
          line: 'A conservative value after renovation, based on homes that sold recently after a full update.'
        }
      ]
    }
  },

  system: {
    eyebrow: 'METHOD · 02',
    headingLine1: 'I have a system.',
    headingLine2Italic: 'Of course I do.',
    scriptNote: 'creative, but organized',
    steps: [
      {
        number: '01',
        title: 'Observe',
        description:
          'I walk the house and the street, and photograph how the space is really lived in.'
      },
      {
        number: '02',
        title: 'Measure',
        description:
          'County records, comparable sales, flood zone and taxes, so the plan starts from real numbers.'
      },
      {
        number: '03',
        title: 'Design',
        description:
          'One clear direction for layout, materials, color and light, focused on what owners and buyers value.'
      },
      {
        number: '04',
        title: 'Prove',
        description:
          'I check the plan against the budget, the monthly cost and the value it adds, until the numbers agree with the mood board.'
      }
    ]
  },

  currently: {
    headingLine1: 'Currently',
    headingItalicSuffix: '…',
    updatedMonthYear: 'DECEMBER 2026',
    items: [
      {
        term: 'Studying',
        definition:
          'Interior design, for my certification, and the 1950s to 1970s CBS ranch houses of Broward County.'
      },
      {
        term: 'Analyzing',
        definition:
          'How much more a fully updated home sells for per square foot than an original one in East Broward.'
      },
      {
        term: 'Building',
        definition:
          'My own tools for connecting a room-by-room budget to what the house will appraise for.'
      },
      {
        term: 'Shooting',
        definition:
          'Afternoon shadow studies on pale stucco, coastal foliage, and tactile interior details around Fort Lauderdale.'
      },
      {
        term: 'Planning',
        definition:
          'Our family’s move into real estate development, where I lead acquisitions.'
      }
    ]
  },

  series: {
    eyebrow: 'SERIES · NO. 01',
    headingLine1: 'Design it,',
    headingLine2Italic: 'then run the numbers.',
    intro:
      'I take a real South Florida property, design its renovation and put the purchase and renovation numbers right next to the design.',
    before: {
      tag: 'BEFORE · AS-IS',
      src: '/images/inspiration/stucco-and-shadow.webp',
      alt: 'Cream stucco Mediterranean facade with stone balustrade and sharp palm shadows representing the as-is study',
      caption: 'As-is study · 1,580 living sf · original interior & openings (UAD C4)'
    },
    after: {
      tag: 'AFTER · CONCEPT',
      src: '/images/inspiration/pool-pavilion.webp',
      alt: 'Weathered teak daybeds, ivory umbrella, and calm courtyard pool framed by palms representing the design concept',
      caption: 'Design direction · limewash envelope, kitchen-bath rework & courtyard pavilion (target C2)'
    },
    metrics: [
      {
        label: 'List',
        value: '$545,000',
        detail: '$345 / sf · as-is basis'
      },
      {
        label: 'Design budget',
        value: '$72,000',
        detail: 'interior, openings & courtyard'
      },
      {
        label: 'Est. after',
        value: '$715,000',
        detail: '$453 / sf · C2 comp median'
      }
    ],
    note: 'A study for learning. Not a listing, an appraisal or an offer.'
  },

  specSheet: {
    eyebrow: 'SPEC SHEET · 03',
    headingLine1: 'Florencia,',
    headingLine2Italic: 'itemized.',
    items: [
      {
        label: 'Based in',
        value: 'Broward County, South Florida'
      },
      {
        label: 'Thinks in',
        value: 'Floor plans, daylight, type and price per square foot'
      },
      {
        label: 'Collects',
        value: 'Linen & stone samples, architectural monographs, and neighborhood comp sheets'
      },
      {
        label: 'Weakness',
        value: 'Double espressos, arched openings, and good-bones houses with terrible listing photos'
      },
      {
        label: 'Background',
        value: 'My husband and I run a residential roofing company, so I know how houses get built, what they cost and where projects go off track.'
      },
      {
        label: 'Believes',
        value: 'A space should move you at the doorway and still make sense in a spreadsheet.'
      }
    ]
  },

  journal: {
    eyebrow: 'DISPATCHES · ARCHIVE',
    headingLine1: 'From the',
    headingLine2Italic: 'journal.',
    viewAllLabel: 'ALL ENTRIES →',
    viewAllRoute: 'news',
    defaultCategory: 'DESIGN & SPACE',
    emptyMessage: 'New journal entries arriving soon.'
  },

  newsletter: {
    eyebrow: 'THE NOTE · OCCASIONAL',
    headingLine1: 'One space, one number,',
    headingLine2Italic: 'one note.',
    description:
      'A short note when I have something worth your time: a room worth studying, one real South Florida market number and what I took from it.',
    inputLabel: 'Email address',
    inputPlaceholder: 'you@example.com',
    buttonLabel: 'SUBSCRIBE',
    submittingLabel: 'SAVING…',
    consentText:
      'By subscribing, you agree to receive occasional email notes from Florencia Nuñez. Unsubscribe anytime.',
    successTitle: 'You’re on the list.',
    successMessage: 'Thank you for reading along — look out for the next note.'
  },

  workWithMe: {
    eyebrow: 'WORK WITH ME · STUDIO',
    headingLine1: 'Brand & web',
    headingLine2Italic: 'for design and real estate pros.',
    description:
      'I design brands and websites for interior designers, architects, small developers and property brands, a few projects each season.',
    buttonLabel: 'VISIT THE STUDIO →',
    route: 'services',
    href: '/?route=services'
  },

  footer: {
    personName: 'Florencia Nuñez',
    rightsText: 'All rights reserved',
    links: [
      { label: 'Terms', href: '/?route=terms', route: 'terms' },
      { label: 'Privacy', href: '/?route=privacy', route: 'privacy' }
    ]
  }
};

/**
 * Splits a journal/blog title into a roman first part and an italic second part
 * so every post in "From the journal" follows the editorial heading rule.
 */
export function splitJournalTitle(rawTitle = '') {
  const title = String(rawTitle || '').trim();
  if (!title) {
    return { firstPart: 'Untitled', italicPart: '' };
  }

  // Prefer natural editorial punctuation splits (: or — or –)
  const colonIdx = title.indexOf(': ');
  if (colonIdx > 0 && colonIdx < title.length - 2) {
    return {
      firstPart: title.slice(0, colonIdx + 1),
      italicPart: title.slice(colonIdx + 2).trim()
    };
  }

  for (const sep of [' — ', ' – ', ' - ']) {
    const idx = title.indexOf(sep);
    if (idx > 0 && idx < title.length - sep.length) {
      return {
        firstPart: title.slice(0, idx) + ' —',
        italicPart: title.slice(idx + sep.length).trim()
      };
    }
  }

  const words = title.split(/\s+/);
  if (words.length <= 2) {
    return {
      firstPart: words[0],
      italicPart: words.slice(1).join(' ')
    };
  }

  const splitAt = Math.ceil(words.length * 0.55);
  return {
    firstPart: words.slice(0, splitAt).join(' '),
    italicPart: words.slice(splitAt).join(' ')
  };
}

/**
 * Resolves a concise uppercase mono category tag for a blog post.
 */
export function resolveJournalCategory(post = {}, fallback = 'DESIGN & SPACE') {
  if (post?.category && String(post.category).trim()) {
    return String(post.category).trim().toUpperCase();
  }
  const haystack = `${post?.title || ''} ${post?.excerpt || ''}`.toLowerCase();
  if (/(comp|sqft|\/sf|fha|appraisal|underwrit|cap rate|rehab|duplex|invest|market|tax)/.test(haystack)) {
    return 'REAL ESTATE';
  }
  if (/(pilates|studio|sauna|wellness|sanctuary|recovery)/.test(haystack)) {
    return 'SPACES · SOUTH FL';
  }
  if (/(brand|identity|website|typography|palette|interior|architect|light|stucco)/.test(haystack)) {
    return 'DESIGN';
  }
  return fallback;
}

