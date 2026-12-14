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

const POSITION_MAP = {
  goleiro: 'GOL',
  zagueiro: 'ZAG',
  'lateral esquerdo': 'LE',
  'lateral direito': 'LD',
  volante: 'VOL',
  'meio campo': 'MC',
  'meio-campo': 'MC',
  'meia ofensivo': 'MEI',
  'meia esquerda': 'ME',
  'meia direita': 'MD',
  'ponta esquerda': 'PE',
  'ponta direita': 'PD',
  atacante: 'ATA',
  centroavante: 'ATA',
};

function mapPosition(raw) {
  const norm = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
  return POSITION_MAP[norm] ?? raw.trim().toUpperCase();
}

function computeAgeFromBirthDate(birthDateStr) {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(birthDateStr.trim());
  if (!m) return 22;
  const day = Number(m[1]);
  const month = Number(m[2]);
  const year = Number(m[3]);
  // Data-base da temporada 2026
  const refYear = 2026;
  const refMonth = 6;
  const refDay = 1;
  let age = refYear - year;
  if (month > refMonth || (month === refMonth && day > refDay)) {
    age -= 1;
  }
  return Math.max(15, Math.min(48, age));
}

function main() {
  if (!fs.existsSync(CSV_DIR)) {
    console.error(`Pasta não encontrada: ${CSV_DIR}`);
    process.exit(1);
  }

  const files = fs
    .readdirSync(CSV_DIR)
    .filter(
      (f) =>
        f.toLowerCase().endsWith('.csv') &&
        f.toLowerCase() !== 'times.csv'
    )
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
      // Pula cabeçalhos (novo formato ID,Clube,Nome,... ou antigo Clube,Jogador,...)
      const cleanLine = line.replace(/^\uFEFF/, '');
      if (
        cleanLine.startsWith('ID,Clube,') ||
        cleanLine.startsWith('Clube,Jogador,')
      ) {
        continue;
      }

      const cols = parseCsvLine(line);
      if (cols.length < 10) continue;

      const [
        rawId,
        clubName,
        fullName,
        nickname,
        nationality,
        birthDate,
        numberStr,
        posStr,
        ovrStr,
        potStr,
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
        .map((p) => mapPosition(p))
        .filter(Boolean);

      const primaryPosition = positions[0] ?? 'MC';
      const displayName = nickname || fullName;
      const ovr = Number(ovrStr) || 70;
      const potential = Math.max(ovr, Number(potStr) || ovr);
      const shirtNumber = Number(numberStr) || undefined;
      const playerIndex = clubs[clubId].players.length + 1;

      clubs[clubId].players.push({
        id: `${clubId}-${rawId || playerIndex}-${slugify(displayName)}`,
        name: displayName,
        fullName: fullName || displayName,
        number: shirtNumber,
        age: computeAgeFromBirthDate(birthDate),
        birthDate,
        nationality,
        position: primaryPosition,
        positions,
        isGoalkeeper: primaryPosition === 'GOL',
        ovr,
        potential,
      });

      totalPlayers += 1;
    }
  }

  // Ordena jogadores por OVR decrescente em cada clube
  for (const club of Object.values(clubs)) {
    club.players.sort((a, b) => b.ovr - a.ovr || b.potential - a.potential);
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
