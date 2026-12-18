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

// node scripts/sync-db.mjs --europe ../dbFootSIM
const espn=[359,382,364,363,360,367,362,361,393,331,337,349,368,384,357,366,370,373,388,306,
83,1068,86,89,93,97,244,102,85,2922,101,1538,94,96,88,243,90,87,3751,99,
132,124,131,11420,134,126,7911,125,268,3841,2950,127,122,10388,137,598,133,3307];
async function europe(root){
 const defs={Inglaterra:['premier league','Premier League'],Espanha:['la liga','La Liga'],Alemanha:['bundesliga','Bundesliga']};
 const teams=[], clubs={}, ids=new Set(),names=new Map();
 const meta={};
 await Promise.all(['eng.1','esp.1','ger.1'].map(async l=>{
 const data=await(await fetch('https://site.api.espn.com/apis/site/v2/sports/soccer/'+l+'/teams?limit=60')).json();
 for(const {team} of data.sports[0].leagues[0].teams)meta[team.id]=team;
 }));
 for(const row of fs.readFileSync(path.join(root,'Times.csv'),'utf8').trim().split(/\r?\n/).slice(1)){
 const [no,,name,country]=parseCsvLine(row);
 if(!defs[country])continue;
 const [folder,league]=defs[country],id=slugify(name);
 const lines=fs.readFileSync(path.join(root,folder,name+'.csv'),'utf8').trim().split(/\r?\n/).slice(1);
 const players=lines.map(line=>{
 const [raw,,fullName,nick,nationality,birthDate,num,pos,ovr,pot]=parseCsvLine(line);
 const positions=pos.split('/').map(mapPosition);
 const [d,m,y]=birthDate.split('/').map(Number);
 const age=2027-y-Number(m>1||d>6);
 const pid=id+'-'+raw+'-'+slugify(nick||fullName);
 if(ids.has(pid)||!+ovr||!+pot||!age)throw Error(line);
 ids.add(pid);
 const key=fullName+birthDate;
 if(names.has(key))console.warn('Nome e data repetidos',key,id,names.get(key));names.set(key,id);
 return {id:pid,name:nick||fullName,fullName,number:+num||undefined,age,birthDate,nationality,position:positions[0],positions,isGoalkeeper:positions[0]==='GOL',ovr:+ovr,potential:Math.max(+ovr,+pot)};
 }).sort((a,b)=>b.ovr-a.ovr||b.potential-a.potential);
 if(!players.some(p=>p.isGoalkeeper))throw Error(name);
 clubs[id]={id,name,players};
 const source=espn[+no-41],data=meta[source];
 const color=data.color||'194879',alt=data.alternateColor||'ffffff';
 teams.push({id,name,league,source,shortName:data.abbreviation,crestStyle:'generic',primaryColor:'#'+color,secondaryColor:'#'+alt,accentColor:'#'+alt});
 }
 if(teams.length!==58)throw Error('Esperados 58 clubes');
 fs.writeFileSync('src/data/europe.json',JSON.stringify({teams,clubs}));
 console.log(teams.length,ids.size);
 const queue=[...teams];
 await Promise.all(Array.from({length:6},async()=>{
 while(queue.length){
 const {id,source}=queue.pop();
 const file='assets/crests/'+id+'.png';
 if(fs.existsSync(file))continue;
 for(const link of [meta[source].logos[0].href,'https://a.espncdn.com/i/teamlogos/soccer/500/'+source+'.png']){
 try{const b=Buffer.from(await(await fetch(link)).arrayBuffer());if(b.readUInt32BE(0)!==0x89504e47)continue;fs.writeFileSync(file,b);break;}catch{}
 }
 if(!fs.existsSync(file))console.warn('Falta escudo',id);
 }
 }));
 fs.writeFileSync('src/data/europeCrests.ts',"import type {ImageSourcePropType} from 'react-native';\nexport const europeCrests:Record<string,ImageSourcePropType>={\n"+teams.filter(t=>fs.existsSync('assets/crests/'+t.id+'.png')).map(t=>"  '"+t.id+"': require('../../assets/crests/"+t.id+".png'),").join('\n')+"\n};\n");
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

if(process.argv[2]==='--europe')await europe(process.argv[3]??'../dbFootSIM');else main();
