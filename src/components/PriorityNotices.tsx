import React from 'react';
import {Pressable,StyleSheet,Text,View} from 'react-native';
import type {PriorityAlert} from '../engine/news';

interface Props {
  alerts:PriorityAlert[];
  onReview:(alert:PriorityAlert)=>void;
  compact?:boolean;
  accentColor?:string;
  accentInk?:string;
}

export function PriorityNotices({alerts,onReview,compact,accentColor,accentInk}:Props) {
  if(!alerts.length) return null;
  const labels={offer:['PROPOSTA PENDENTE','PROPOSTAS PENDENTES','Ver propostas'],
    watch:['MERCADO','NOTÍCIAS DO MERCADO','Ver notícia'],
    reply:['RESPOSTA DO MERCADO','RESPOSTAS DO MERCADO','Ler e-mail'],
    report:['RELATÓRIO PRONTO','RELATÓRIOS PRONTOS','Ler relatório']};
  const counts={offer:0,watch:0,reply:0,report:0};
  const visible=alerts.filter(a=>++counts[a.kind]===1||!compact);
  return <View style={[styles.group,compact && styles.horizontal]}>
    {visible.map(alert=>{
      const offer=alert.kind==='offer';
      const count=counts[alert.kind];
      const [single,plural,action]=labels[alert.kind];
      const color=offer?(accentColor ?? '#FCD34D'):alert.kind==='reply'?'#4ADE80':'#38BDF8';
      const isAccentOffer = Boolean(compact && offer && accentColor);
      const tag=compact && count>1 ? count+' '+plural : single;
      return <Pressable key={alert.id} accessibilityRole="button" onPress={()=>onReview(alert)}
        style={({pressed})=>[styles.notice,compact && styles.tile,
          isAccentOffer
            ? {borderLeftWidth:0,backgroundColor:accentColor,borderColor:accentColor}
            : {borderLeftColor:color,backgroundColor:compact?'#1C202B':(offer?'#30291D':'#132D43'),borderColor:'#2B3142'},
          {opacity:pressed ? .75 : 1}]}>
        {compact ? (
          <View style={styles.compactRow}>
            <Text style={[styles.tag,{color:isAccentOffer?(accentInk ?? '#FFFFFF'):color}]} numberOfLines={1}>{tag}</Text>
            <Text style={[styles.compactDot,{color:isAccentOffer?(accentInk ?? '#FFFFFF'):'#6B7280'}]}>·</Text>
            <Text style={[styles.titleCompact,isAccentOffer && {color:accentInk ?? '#FFFFFF'}]} numberOfLines={1}>{alert.title}</Text>
          </View>
        ) : (
          <View style={styles.left}>
            <Text style={[styles.tag,{color}]}>{tag}</Text>
            <Text style={styles.title} numberOfLines={2}>{alert.title}</Text>
            <Text style={styles.detail} numberOfLines={2}>{alert.detail}</Text>
          </View>
        )}
        <Text style={[styles.action,{color:isAccentOffer?(accentInk ?? '#FFFFFF'):color}]}>{compact?'→':action+'  →'}</Text>
      </Pressable>;
    })}
  </View>;
}

const styles=StyleSheet.create({
  group:{gap:6},
  horizontal:{flexDirection:'row',gap:6},
  notice:{borderRadius:3,borderWidth:1,borderLeftWidth:3,paddingVertical:7,paddingHorizontal:10,
    flexDirection:'row',alignItems:'center',gap:8},
  tile:{flex:1,paddingVertical:4,paddingHorizontal:8},
  left:{flex:1,gap:1},
  compactRow:{flex:1,flexDirection:'row',alignItems:'center',gap:5,minWidth:0},
  compactDot:{fontFamily:'Outfit_700Bold',fontSize:10},
  tag:{fontFamily:'Outfit_800ExtraBold',fontSize:8.5,letterSpacing:.7},
  title:{color:'#F8FAFC',fontFamily:'Outfit_700Bold',fontSize:11.5},
  titleCompact:{flex:1,color:'#F8FAFC',fontFamily:'Outfit_700Bold',fontSize:10.5},
  detail:{color:'#CAD8E7',fontFamily:'Outfit_500Medium',fontSize:11},
  action:{fontFamily:'Outfit_800ExtraBold',fontSize:11},
});
