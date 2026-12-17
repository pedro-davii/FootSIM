import React from 'react';
import {Pressable,StyleSheet,Text,View} from 'react-native';
import type {PriorityAlert} from '../engine/news';

interface Props {
  alerts:PriorityAlert[];
  onReview:(alert:PriorityAlert)=>void;
  compact?:boolean;
}

export function PriorityNotices({alerts,onReview,compact}:Props) {
  if(!alerts.length) return null;
  const offers=alerts.filter(a=>a.kind==='offer').length;
  const reports=alerts.length-offers;
  const visible=compact?alerts.filter((_,i)=>i===0||i===offers):alerts;
  return <View style={[styles.group,compact && styles.horizontal]}>
    {visible.map(alert=>{
      const offer=alert.kind==='offer';
      const count=offer?offers:reports;
      const color=offer?'#FCD34D':'#7DD3FC';
      const tag=compact && count>1 ? count+(offer?' PROPOSTAS PENDENTES':' RELATÓRIOS PRONTOS')
        : offer?'PROPOSTA PENDENTE':'RELATÓRIO PRONTO';
      return <Pressable key={alert.id} accessibilityRole="button" onPress={()=>onReview(alert)}
        style={({pressed})=>[styles.notice,compact && styles.tile,
          {borderLeftColor:color,backgroundColor:offer?'#30291D':'#132D43',opacity:pressed ? .7 : 1}]}>
        <View style={styles.left}>
          <Text style={[styles.tag,{color}]}>{tag}</Text>
          <Text style={styles.title} numberOfLines={compact?1:2}>{alert.title}</Text>
          {!compact && <Text style={styles.detail} numberOfLines={2}>{alert.detail}</Text>}
        </View>
        <Text style={[styles.action,{color}]}>{compact?'›':offer?'Ver propostas  →':'Ler relatório  →'}</Text>
      </Pressable>;
    })}
  </View>;
}

const styles=StyleSheet.create({
  group:{gap:6},
  horizontal:{flexDirection:'row',marginBottom:10},
  notice:{borderRadius:7,borderLeftWidth:3,paddingVertical:7,paddingHorizontal:11,
    flexDirection:'row',alignItems:'center',gap:10},
  tile:{flex:1},
  left:{flex:1,gap:2},
  tag:{fontFamily:'Outfit_800ExtraBold',fontSize:9,letterSpacing:.7},
  title:{color:'#F8FAFC',fontFamily:'Outfit_700Bold',fontSize:12},
  detail:{color:'#CAD8E7',fontFamily:'Outfit_500Medium',fontSize:11},
  action:{fontFamily:'Outfit_700Bold',fontSize:13},
});
