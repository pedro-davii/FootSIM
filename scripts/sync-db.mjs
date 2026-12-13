import fs from 'node:fs';
import path from 'node:path';

const CSV_DIR = path.resolve(process.cwd(), 'data', 'csv');
const OUT_FILE = path.resolve(process.cwd(), 'src', 'data', 'database.json');

const CLUB_SLUG_OVERRIDES = {
  'vasco da gama': 'vasco',
  'atletico mineiro': 'atletico-mg',
  'athletico paranaense': 'athletico-pr',
  'red bull bragantino': 'bragantino',
  'sao paulo': 'sao-paulo',
};

function slugify(value) {
  const normalized = value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

  if (CLUB_SLUG_OVERRIDES[normalized]) {
    return CLUB_SLUG_OVERRIDES[normalized];
  }

  return normalized.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function parseCsvLine(line) {
  const fields = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      fields.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  fields.push(current.trim());
  return fields;
}

function main() {
  if (!fs.existsSync(CSV_DIR)) {
    console.error(`Pasta não encontrada: ${CSV_DIR}`);
    process.exit(1);
  }

  const files = fs
    .readdirSync(CSV_DIR)
    .filter((f) => f.toLowerCase().endsWith('.csv'))
    .sort();

  const clubs = {};
  let totalPlayers = 0;

  for (const file of files) {
    const fullPath = path.join(CSV_DIR, file);
    const raw = fs.readFileSync(fullPath, 'utf8').replace(/^\uFEFF/, '');
    const lines = raw
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    for (const line of lines) {
      // Pula cabeçalhos (mesmo se houver vários clubes no mesmo CSV)
      if (line.replace(/^\uFEFF/, '').startsWith('Clube,Jogador,')) {
        continue;
      }

      const cols = parseCsvLine(line);
      if (cols.length < 11) continue;

      const [
        clubName,
        playerName,
        ageStr,
        nationality,
        posStr,
        finStr,
        pasStr,
        driStr,
        fisStr,
        defStr,
        ovrStr,
      ] = cols;

      const clubId = slugify(clubName);
      if (!clubs[clubId]) {
        clubs[clubId] = {
          id: clubId,
          name: clubName,
          players: [],
        };
      }

      const positions = posStr
        .split('/')
        .map((p) => p.trim().toUpperCase())
        .filter(Boolean);

      const primaryPosition = positions[0] ?? 'MC';
      const playerIndex = clubs[clubId].players.length + 1;

      clubs[clubId].players.push({
        id: `${clubId}-${playerIndex}-${slugify(playerName)}`,
        name: playerName,
        age: Number(ageStr) || 22,
        nationality,
        position: primaryPosition,
        positions,
        isGoalkeeper: primaryPosition === 'GOL',
        stats: {
          fin: Number(finStr) || 10,
          pas: Number(pasStr) || 10,
          dri: Number(driStr) || 10,
          fis: Number(fisStr) || 10,
          def: Number(defStr) || 10,
        },
        ovr: Number(ovrStr) || 75,
      });

      totalPlayers += 1;
    }
  }

  // Ordena jogadores por OVR decrescente em cada clube
  for (const club of Object.values(clubs)) {
    club.players.sort((a, b) => b.ovr - a.ovr);
  }

  const output = {
    generatedAt: new Date().toISOString(),
    clubCount: Object.keys(clubs).length,
    playerCount: totalPlayers,
    clubs,
  };

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, JSON.stringify(output, null, 2), 'utf8');

  console.log(
    `✅ database.json gerado com ${output.clubCount} clubes e ${output.playerCount} jogadores!`
  );
}

main();
