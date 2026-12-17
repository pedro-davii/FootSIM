import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { contractDate, reais, renewalExpiry, renewalOutlook, sign, suggestedYears } from '../engine/contracts';
import { formatMoneyBRL, RosterPlayer } from '../engine/marketEngine';
import { ContractControls, ContractSignal } from './ContractsView';

interface Props {
  player: RosterPlayer;
  club: string;
  roster: RosterPlayer[];
  date: string;
  room: number;
  onRenew: ContractControls['onRenew'];
  onBack: () => void;
}

export function RenewalView({player,club,roster,date,room,onRenew,onBack}: Props) {
  const c = player.contract!;
  const {expected,active,irritation} = renewalOutlook(player,date);
  const counter = active?.response === 'counter' ? active : undefined;
  const refused = active?.response === 'refused';
  const proposalPanel = React.useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [accepted,setAccepted] = useState(false);
  const validTerm = (n:number) => renewalExpiry(date,n) > c.expires;
  const [years,setYears] = useState(() => {
    let term = counter?.years ?? suggestedYears(player);
    while (term < 5 && !validTerm(term)) term++;
    return term;
  });
  const [salary,setSalary] = useState(counter?.salary ?? c.monthly);
  const step = Math.max(1000,Math.round(expected/20000)*1000);
  const maximum = room + c.monthly;
  const proposal = sign(player,club,roster,date,years,salary).contract!;
  const error = !validTerm(years) ? 'O prazo máximo de cinco anos ainda não estende este contrato.'
    : salary > maximum ? 'A oferta supera a folha em '+reais(salary-maximum)+'/mês.' : '';
  const tone = irritation >= 65 ? styles.red : irritation >= 30 ? styles.gold : styles.mint;
  const mood = irritation >= 65 ? 'Alta' : irritation >= 30 ? 'Moderada' : 'Baixa';
  const title = accepted ? 'Contrato renovado' : refused ? 'Proposta recusada' :
    counter ? 'Contraproposta' : 'Renovação';
  const send = (term:number,amount:number) => {
    const result = onRenew(player.id,term,amount);
    proposalPanel.current?.scrollTo({y:0,animated:false});
    if (result==='accepted') setAccepted(true);
    if (result==='invalid') Alert.alert('Proposta inválida','Confira o prazo e o saldo da folha.');
  };

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <Pressable onPress={onBack} accessibilityRole="button" style={styles.back}>
          <Text style={styles.link}>‹  Elenco</Text>
        </Pressable>
        <Text style={styles.heading} numberOfLines={1}>{player.name}</Text>
        <Text style={styles.muted}>{player.position} · {player.age} anos · OVR {player.ovr}</Text>
      </View>

      <View style={styles.columns}>
        <ScrollView style={styles.left} contentContainerStyle={styles.content}>
          <Text style={styles.label}>{accepted ? 'Novo salário mensal' : 'Salário esperado'}</Text>
          <Text style={styles.money}>{reais(accepted ? c.monthly : counter?.counter ?? expected)}</Text>
          {!accepted && <Text style={styles.muted}>Atual · {reais(c.monthly)}/mês</Text>}
          <Text style={styles.text}>{c.role} até {contractDate(c.expires)}</Text>
          <Text style={styles.muted}>Multa · {formatMoneyBRL(c.clause)}</Text>
          <View style={styles.divider}/>
          <View style={styles.line}>
            <Text style={styles.text}>Satisfação</Text>
            <ContractSignal kind="happiness" value={c.happiness}/>
          </View>
          <View style={styles.line}>
            <Text style={styles.text}>Interesse em ficar</Text>
            <ContractSignal kind="interest" value={c.interest}/>
          </View>
          {!accepted && <>
            <View style={styles.line}>
              <Text style={styles.text}>Irritação</Text>
              <Text style={[styles.text,tone]}>{mood}</Text>
            </View>
            <View style={styles.track}>
              <View style={[styles.fill,{width:`${irritation}%`,backgroundColor:tone.color}]}/>
            </View>
            <Text style={styles.muted}>A irritação diminui a cada dia sem propostas.</Text>
          </>}
        </ScrollView>

        <ScrollView ref={proposalPanel} style={styles.right} contentContainerStyle={styles.content}>
          <Text accessibilityLiveRegion="polite" style={[styles.title,refused?styles.red:counter?styles.gold:styles.mint]}>{title}</Text>
          {accepted ? <>
            <Text style={styles.text}>{player.name} aceitou sua proposta e fica até {contractDate(c.expires)}.</Text>
            <Text style={styles.muted}>Folha disponível · {reais(room)}/mês</Text>
            <Pressable style={styles.primary} onPress={onBack}><Text style={styles.primaryText}>Voltar ao elenco</Text></Pressable>
          </> : <>
            {active && <View style={styles.reply}>
              <Text style={styles.text}>“{active.message}”</Text>
              <Text style={styles.muted}>Última oferta · {reais(active.salary)}/mês</Text>
              <Text style={styles.muted}>{active.until>c.expires ? (refused?'Não há tempo para retomar antes do vencimento.':'Responda até '+contractDate(c.expires))
                : (refused ? 'Retome em ' : 'Responda antes de ')+contractDate(active.until)}</Text>
              {counter && (counter.counter<=maximum ?
                <Pressable style={styles.primary} onPress={()=>send(counter.years,counter.counter)}>
                  <Text style={styles.primaryText}>Aceitar contraproposta</Text>
                </Pressable> : <Text style={[styles.text,styles.gold]}>O pedido ultrapassa a folha disponível.</Text>)}
            </View>}
            {!refused && <>
              <Text style={styles.label}>{counter?'Nova oferta mensal':'Oferta mensal'}</Text>
              <View style={styles.line}>
                <Pressable accessibilityLabel="Reduzir salário" style={styles.adjust}
                  onPress={()=>setSalary(n=>Math.max(1000,n-step))}><Text style={styles.symbol}>−</Text></Pressable>
                <Text style={styles.offer}>{reais(salary)}</Text>
                <Pressable accessibilityLabel="Aumentar salário" style={styles.adjust}
                  onPress={()=>setSalary(n=>n+step)}><Text style={styles.symbol}>+</Text></Pressable>
              </View>
              <View style={styles.line}>
                <Text style={styles.muted}>Máx. {reais(maximum)}</Text>
                <Pressable hitSlop={5} onPress={()=>setSalary(counter?.counter ?? expected)}>
                  <Text style={styles.link}>Igualar pedido</Text>
                </Pressable>
              </View>
              <Text style={styles.label}>Prazo em anos</Text>
              <View style={styles.terms}>
                {[1,2,3,4,5].map(n=><Pressable key={n} disabled={!validTerm(n)}
                  accessibilityState={{selected:n===years,disabled:!validTerm(n)}}
                  style={[styles.term,years===n && styles.selected,!validTerm(n) && styles.disabled]}
                  onPress={()=>setYears(n)}><Text style={styles.text}>{n}</Text></Pressable>)}
              </View>
              {error ? <Text style={[styles.text,styles.gold]}>{error}</Text> : <>
                <Text style={styles.muted}>Até {contractDate(proposal.expires)} · Multa {formatMoneyBRL(proposal.clause)}</Text>
                <Pressable style={counter?styles.secondary:styles.primary} onPress={()=>send(years,salary)}>
                  <Text style={counter?styles.text:styles.primaryText}>{counter?'Enviar nova oferta':'Enviar proposta'}</Text>
                </Pressable>
              </>}
            </>}
          </>}
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root:{flex:1,gap:9},
  header:{flexDirection:'row',alignItems:'center',gap:12},
  heading:{flex:1,color:'#F8FAFC',fontSize:18,fontFamily:'Outfit_800ExtraBold'},
  back:{paddingVertical:8,paddingRight:6},
  link:{color:'#5CE1B8',fontSize:12,fontFamily:'Outfit_700Bold'},
  columns:{flex:1,flexDirection:'row',gap:12},
  left:{flex:1,backgroundColor:'#111D2D',borderRadius:10},
  right:{flex:1.35,backgroundColor:'#162436',borderRadius:10},
  content:{padding:12,gap:8},
  line:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',flexWrap:'wrap',gap:4},
  label:{color:'#B0C3D7',fontSize:12,fontFamily:'Outfit_700Bold'},
  money:{fontFamily:'Outfit_800ExtraBold',color:'#5CE1B8',fontSize:21},
  offer:{fontFamily:'Outfit_800ExtraBold',color:'#F8FAFC',fontSize:17},
  text:{fontFamily:'Outfit_600SemiBold',fontSize:12,color:'#F1F5F9'},
  muted:{fontFamily:'Outfit_600SemiBold',fontSize:11,color:'#ADC0D6'},
  title:{fontFamily:'Outfit_800ExtraBold',fontSize:16},
  mint:{color:'#5CE1B8'},gold:{color:'#FACC15'},red:{color:'#FB7185'},
  divider:{height:1,backgroundColor:'#304157',marginVertical:2},
  track:{height:5,borderRadius:3,backgroundColor:'#31435B',overflow:'hidden'},
  fill:{height:5},
  reply:{gap:6,padding:9,borderLeftWidth:2,borderLeftColor:'#FACC15',backgroundColor:'#0D192A'},
  adjust:{width:36,height:34,alignItems:'center',justifyContent:'center',backgroundColor:'#28405B',borderRadius:7},
  symbol:{color:'#FFF',fontSize:19,fontFamily:'Outfit_700Bold'},
  terms:{flexDirection:'row',gap:5},
  term:{flex:1,minHeight:32,alignItems:'center',justifyContent:'center',borderRadius:6,backgroundColor:'#243852'},
  selected:{backgroundColor:'#12604F',borderWidth:1,borderColor:'#5CE1B8'},
  disabled:{opacity:.35},
  primary:{backgroundColor:'#5CE1B8',borderRadius:7,paddingVertical:10,alignItems:'center'},
  primaryText:{color:'#0A1923',fontFamily:'Outfit_800ExtraBold',fontSize:12},
  secondary:{backgroundColor:'#29425C',borderRadius:7,paddingVertical:10,alignItems:'center'},
});
