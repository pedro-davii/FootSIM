import React, {useState} from 'react';
import {Alert,Pressable, StyleSheet, Text, View} from 'react-native';
import Svg, {Path} from 'react-native-svg';
import {reais, settlementTerms, SettlementShare} from '../engine/contracts';
import {RosterPlayer,formatMoneyBRL,computePlayerMarketValue} from '../engine/marketEngine';

type Props = {
  player: RosterPlayer;
  date: string;
  budget: number;
  sale: boolean;
  loan: boolean;
  onRenew: () => void;
  onSalePolicy:(id:string,mode:'list'|'block'|'normal',price?:number)=>void;
  onListing: (id:string,loan:boolean) => void;
  onRelease: (id:string,share:SettlementShare) => void;
  accentColor?: string;
  accentInk?: string;
};

const icons = {
  renew:'M20 10a8 8 0 0 0-14-4L3 9m0-6v6h6 M4 14a8 8 0 0 0 14 4l3-3m0 6v-6h-6',
  loan:'M12 3a9 9 0 1 1-8 5 M3 3v5h5 M12 7v5l4 2',
  sale:'M3 7h17l-4-4m5 14H4l4 4',
  release:'M10 4H4v16h6m-1-8h12l-5-5m5 5-5 5',
  check:'M4 12l5 5L20 6',
};

function Tool({kind,label,onPress,listed=false,accentColor='#22C55E',accentInk='#042211'}:{
  kind:keyof typeof icons; label:string; onPress:()=>void; listed?:boolean; accentColor?:string; accentInk?:string;
}) {
  const color = kind==='renew' ? accentInk : kind==='release' ? '#FDA4AF' : listed ? accentColor : '#E2E8F0';
  return (
    <Pressable accessibilityRole="button" accessibilityState={{selected:listed}} onPress={onPress}
      style={({pressed})=>[
        styles.tool,
        kind==='renew' && {backgroundColor:accentColor,borderColor:accentColor,paddingHorizontal:14},
        kind==='release' && styles.releaseTool,
        listed && {borderColor:accentColor,backgroundColor:'#171A24'},
        pressed && styles.dim,
      ]}>
      <Svg width={14} height={14} viewBox="0 0 24 24">
        <Path d={listed?icons.check:icons[kind]} stroke={color} strokeWidth={2.1} fill="none"
          strokeLinecap="round" strokeLinejoin="round"/>
      </Svg>
      <Text style={[styles.label,{color}]} numberOfLines={1} adjustsFontSizeToFit>{label}</Text>
    </Pressable>
  );
}

function Action({label,onPress,danger=false,primary=false,disabled=false,accentColor='#22C55E',accentInk='#042211'}:{
  label:string; onPress:()=>void; danger?:boolean; primary?:boolean; disabled?:boolean; accentColor?:string; accentInk?:string;
}) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress}
    style={({pressed})=>[
      styles.button,
      primary && {backgroundColor:accentColor,borderColor:accentColor},
      danger && styles.danger,
      (pressed||disabled) && styles.dim,
    ]}>
    <Text style={[styles.label,primary && {color:accentInk},danger && styles.red]}>{label}</Text>
  </Pressable>;
}

export function ContractMenu({player,date,budget,sale,loan,onRenew,onListing,onRelease,onSalePolicy,accentColor='#22C55E',accentInk='#042211'}:Props) {
  const [rescind,setRescind] = useState(false);
  const [offer,setOffer] = useState<SettlementShare|null>(null);
  const [market,setMarket]=useState(false);
  const value=computePlayerMarketValue(player);
  const [price,setPrice]=useState(player.contract?.askingPrice??value);
  const blocked=player.contract?.blocked;
  const step=Math.max(.1,Math.round(value*.5)/10);
  const save=(mode:'block'|'list'|'normal')=>{
    onSalePolicy(player.id,mode,mode==='list'?price:undefined);setMarket(false);
  };
  if(market)return <View style={styles.panel}>
    <View style={styles.row}>
      <Text style={styles.text}>Preço pedido</Text>
      <Action label="−" onPress={()=>setPrice(Math.max(.1,Math.round((price-step)*10)/10))}/>
      <Text style={styles.text}>{formatMoneyBRL(price)}</Text>
      <Action label="+" onPress={()=>setPrice(Math.round((price+step)*10)/10)}/>
      <Action label="Valor de mercado" onPress={()=>setPrice(value)}/>
    </View>
    <View style={styles.row}>
      <Action primary accentColor={accentColor} accentInk={accentInk} label={sale?'Salvar preço':'Listar para venda'} onPress={()=>save('list')}/>
      {(sale||blocked)&&<Action label={sale?'Retirar da venda':'Desbloquear'} onPress={()=>save('normal')}/>}
      {!blocked&&<Action danger label="Bloquear propostas" onPress={()=>Alert.alert('Bloquear propostas?', 'As propostas em aberto serão recusadas. A multa ainda pode ser acionada.',[{text:'Voltar',style:'cancel'},{text:'Bloquear',onPress:()=>save('block')}])}/>}
      <Action label="Voltar" onPress={()=>setMarket(false)}/>
    </View>
  </View>;
  if (!rescind) return (
    <View style={styles.toolbar}>
      <Tool kind="renew" label="RENOVAR" accentColor={accentColor} accentInk={accentInk} onPress={onRenew}/>
      <Tool kind="loan" listed={loan} accentColor={accentColor} accentInk={accentInk} label={loan?'Retirar de empréstimo':'Emprestar'} onPress={()=>onListing(player.id,true)}/>
      <Tool kind="sale" listed={sale} accentColor={accentColor} accentInk={accentInk} label={blocked?'Desbloquear':sale?'Editar venda':'Venda / Bloqueio'} onPress={()=>setMarket(true)}/>
      <View style={styles.divider}/>
      <Tool kind="release" label="Rescindir" onPress={()=>setRescind(true)}/>
    </View>
  );

  const {total,cost,share} = settlementTerms(player,date,offer??0);
  const insufficient = cost>budget*1e6;
  return (
    <View style={styles.panel}>
      <Text style={styles.text}>Rescisão de {player.name} · Salários restantes {reais(total)}</Text>
      {offer===null ? (
        <View style={styles.row}>
          {([0,.5,1] as const).map(part=>
            <Action key={part} label={part===0?'Propor sem custo':part*100+'% · '+reais(total*part)}
              onPress={()=>setOffer(part)}/>)}
          <Action label="Cancelar" onPress={()=>setRescind(false)}/>
        </View>
      ) : <>
        <Text style={styles.text}>{share===offer?'Proposta aceita.':'Contraproposta do jogador de '+share*100+'%.'} O jogador ficará livre e o clube pagará {reais(cost)}.{insufficient?' Saldo insuficiente.':''}</Text>
        <View style={styles.row}>
          <Action label="Cancelar" onPress={()=>{setOffer(null);setRescind(false);}}/>
          <Action label="Rever proposta" onPress={()=>setOffer(null)}/>
          <Action label={'Confirmar rescisão · '+reais(cost)} disabled={insufficient} danger onPress={()=>onRelease(player.id,share)}/>
        </View>
      </>}
    </View>
  );
}

const styles=StyleSheet.create({
  toolbar:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',paddingHorizontal:4,paddingTop:8,gap:6},
  tool:{flexDirection:'row',alignItems:'center',justifyContent:'center',gap:6,minHeight:32,
    paddingHorizontal:10,borderRadius:3,borderWidth:1,borderColor:'#2B3142',backgroundColor:'#1C202B',flexShrink:1},
  releaseTool:{backgroundColor:'#2A1419',borderColor:'rgba(230, 57, 70, 0.45)'},
  divider:{width:1,height:18,backgroundColor:'rgba(255, 255, 255, 0.12)'},
  row:{flexDirection:'row',alignItems:'center',gap:6,paddingVertical:3},
  panel:{padding:8,marginTop:6,gap:6,backgroundColor:'#171A24',borderWidth:1,borderColor:'#2B3142',borderRadius:3},
  button:{flexGrow:1,flexShrink:1,backgroundColor:'#1C202B',borderWidth:1,borderColor:'#2B3142',borderRadius:3,paddingHorizontal:8,minHeight:32,justifyContent:'center'},
  label:{fontFamily:'Outfit_800ExtraBold',fontSize:10.5,letterSpacing:0.4,flexShrink:1,color:'#E2E8F0',textAlign:'center'},
  text:{color:'#E2E8F0',fontFamily:'Outfit_600SemiBold',fontSize:11.5},
  danger:{backgroundColor:'#2A1419',borderColor:'rgba(230, 57, 70, 0.5)'},
  red:{color:'#FDA4AF'},
  dim:{opacity:.55},
});
