import AsyncStorage from '@react-native-async-storage/async-storage';
import * as fs from 'expo-file-system/legacy';

// Cada carreira e seu backup ficam em arquivos distintos, fora da cota do AsyncStorage.
const root = fs.documentDirectory && fs.documentDirectory+'footsim-saves/';
const oldList = '@footsim/careers/v1';
const primary = '@footsim/careers/v2/';
const backup = '@footsim/backups/v2/';
const exists = async (path:string) => (await fs.getInfoAsync(path)).exists;

function folder() {
  if (!root) throw Error('Pasta de documentos indisponível');
  return root;
}

// A codificação não usa barras, escapes de URI ou caracteres de caminho do ID.
function file(key:string) {
  const name = key.replace(/[^a-zA-Z0-9_-]/g,c=>'~'+c.charCodeAt(0).toString(16).padStart(4,'0'));
  return folder()+name+'.json';
}

async function getItem(key:string) {
  if (key===oldList) return AsyncStorage.getItem(key);
  const path = file(key);
  if (await exists(path)) return fs.readAsStringAsync(path);
  // Se a troca do arquivo principal foi interrompida, a cópia anterior já foi verificada.
  if (key.startsWith(primary) && await exists(file(backup+key.slice(primary.length)))) {
    return fs.readAsStringAsync(file(backup+key.slice(primary.length)));
  }
  return AsyncStorage.getItem(key);
}

async function setItem(key:string,value:string) {
  const path = file(key);
  if (!await exists(folder())) await fs.makeDirectoryAsync(folder(),{intermediates:true});
  const temp = path+'.tmp';
  await fs.writeAsStringAsync(temp,value);
  if (await fs.readAsStringAsync(temp)!==value) throw Error('A verificação do arquivo salvo falhou');
  await fs.moveAsync({from:temp,to:path});
}

async function getAllKeys() {
  const keys = new Set(await AsyncStorage.getAllKeys());
  if (await exists(folder())) {
    for (const name of await fs.readDirectoryAsync(folder())) {
      if (!name.endsWith('.json')) continue;
      const key = name.slice(0,-5).replace(/~([0-9a-f]{4})/g,(_,hex)=>String.fromCharCode(parseInt(hex,16)));
      keys.add(key.startsWith(backup) ? primary+key.slice(backup.length) : key);
    }
  }
  return [...keys];
}

async function removeItem(key:string) {
  await AsyncStorage.removeItem(key);
  if (key===oldList) return;
  const path = file(key);
  await fs.deleteAsync(path+'.tmp',{idempotent:true});
  await fs.deleteAsync(path,{idempotent:true});
}

export default {getItem,setItem,getAllKeys,removeItem};
