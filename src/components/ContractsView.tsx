import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { contractDate, Payroll, reais } from '../engine/contracts';
import { formatMoneyBRL, RosterPlayer } from '../engine/marketEngine';

export interface ContractControls {
  date: string;
  wages: Payroll;
  onRenew: (id:string,years:number,salary:number)=>'accepted'|'counter'|'refused'|'invalid';
}

export function Terms({years,setYears,salary,setSalary,minimum}:{
  years:number; setYears:(n:number)=>void; salary:number; setSalary:(n:number)=>void; minimum:number;
}) {
  const step=Math.max(1000,Math.round(minimum/20000)*1000);
  return <View style={styles.terms}>
    <View style={styles.row}>
      <Text style={styles.label}>ANOS</Text>
      {[1,2,3,4,5].map(n=><Pressable key={n} accessibilityRole="button" accessibilityLabel={n+' ano(s)'}
        onPress={()=>setYears(n)} style={[styles.button,years===n && styles.active]}>
        <Text style={styles.text}>{n}</Text>
      </Pressable>)}
    </View>
    <View style={styles.row}>
      <Pressable accessibilityLabel="Reduzir salário" style={styles.button} onPress={()=>setSalary(Math.max(minimum,salary-step))}>
        <Text style={styles.text}>−</Text>
      </Pressable>
      <Text style={styles.text}>{reais(salary)}/mês</Text>
      <Pressable accessibilityLabel="Aumentar salário" style={styles.button} onPress={()=>setSalary(salary+step)}>
        <Text style={styles.text}>+</Text>
      </Pressable>
    </View>
  </View>;
}

const interestBars = ['M5 15.5v-1.5', 'M10 15.5v-6', 'M15 15.5V5'];
const mouths = ['', 'M7 14Q10 10 13 14','M7 13H13','M6.5 12Q10 16 13.5 12'];

export function ContractSignal({kind, value}: {kind:'happiness'|'interest'; value:number}) {
  const level = value >= 75 ? 3 : value >= 50 ? 2 : 1;
  const color = level === 3 ? '#5CE1B8' : level === 2 ? '#FACC15' : '#FB7185';
  const mood = kind === 'happiness';
  const label = mood ? ['','Insatisfeito','Neutro','Satisfeito'][level]
    : ['','Baixo interesse','Interesse moderado','Alto interesse'][level];
  return (
    <Svg width={19} height={19} viewBox="0 0 20 20" accessible accessibilityLabel={label}>
      {mood ? (
        <Path d={'M2 10a8 8 0 1 0 16 0a8 8 0 1 0-16 0 M7 8v.35 M13 8v.35 '+mouths[level]}
          stroke={color} strokeWidth={1.65} strokeLinecap="round" fill="none"/>
      ) : <>
        {level<3 && <Path d={interestBars.slice(level).join(' ')} stroke="#394B64" strokeWidth={3.4} strokeLinecap="round"/>}
        <Path d={interestBars.slice(0,level).join(' ')} stroke={color} strokeWidth={3.4} strokeLinecap="round"/>
      </>}
    </Svg>
  );
}

export function ContractSummary({player}:{player:RosterPlayer}) {
  const c=player.contract;
  if (!c) return null;
  return <View style={styles.summary}>
    <Text style={styles.label}>{c.source==='Carreira'?'Contrato da carreira':'Vencimento '+c.source.toLowerCase()}</Text>
    <Text style={styles.text}>{contractDate(c.expires)}  ·  {reais(c.monthly)}/mês  ·  {c.role}</Text>
    <View style={[styles.row,{flexWrap:'wrap'}]}>
      <Text style={styles.note}>Multa {formatMoneyBRL(c.clause)}   </Text>
      <Text style={styles.note}>Satisfação</Text>
      <ContractSignal kind="happiness" value={c.happiness}/>
      <Text style={styles.note}>Interesse em ficar</Text>
      <ContractSignal kind="interest" value={c.interest}/>
    </View>
  </View>;
}

const styles=StyleSheet.create({
  row:{flexDirection:'row',alignItems:'center',gap:5},
  terms:{flexDirection:'row',alignItems:'center',flexWrap:'wrap',gap:8,justifyContent:'space-between'},
  button:{minWidth:32,minHeight:32,borderRadius:7,backgroundColor:'#203451',alignItems:'center',justifyContent:'center',paddingHorizontal:9},
  active:{backgroundColor:'#12604F'},
  label:{fontFamily:'Outfit_700Bold',color:'#5CE1B8',fontSize:11},
  text:{fontFamily:'Outfit_700Bold',color:'#F1F5F9',fontSize:12},
  note:{fontFamily:'Outfit_600SemiBold',color:'#BDD0E5',fontSize:11},
  warning:{fontFamily:'Outfit_700Bold',color:'#FACC15',fontSize:11},
  summary:{gap:4,backgroundColor:'#182B41',borderRadius:8,padding:10,marginVertical:4},
});
