import React, {useState} from 'react';
import {FlatList, Pressable, ScrollView, StyleSheet, Text, View} from 'react-native';
import type {NewsItem} from '../engine/seasonEngine';
import {getTeamById} from '../engine/divisions';
import {NewsDestination, NewsSection, newsAction, newsOutlet, newsTopic, sections} from '../engine/news';
import type {Team} from '../types/game';
import {NewsIcon} from './Icons';
import {TeamCrest} from './TeamCrest';

interface Props {
  news: NewsItem[];
  selectedId?: string;
  onSelect: (id:string)=>void;
  onReadAll: ()=>void;
  onGo: (tab:NewsDestination,playerId?:string)=>void;
  pending: {id:string;decisionOn?:string}[];
}

function stamp(item:NewsItem) {
  return item.date ? item.date.split('-').reverse().join('/') : 'Rodada '+item.round;
}

function resolveTeams(ids?:string[]):Team[] {
  if (!ids?.length) return [];
  const teams:Team[] = [];
  for (const id of ids) {
    if (!id) continue;
    try {
      const t = getTeamById(id);
      if (t.id) teams.push(t);
    } catch {
      // Ignora IDs desconhecidos em saves legados.
    }
  }
  return teams.slice(0, 2);
}

const keyForNews = (item:NewsItem)=>item.id;
const ITEM_HEIGHT = 76;

export function NewsView({news,selectedId,onSelect,onReadAll,onGo,pending}:Props) {
  const list = React.useRef<FlatList<NewsItem>>(null);
  const [section,setSection] = useState<NewsSection>('Todas');
  const items = section==='Todas' ? news : news.filter(n=>newsTopic(n).section===section);
  const current = items.find(n=>n.id===selectedId) ?? items[0];
  const unread = news.filter(n=>!n.read).length;
  const topic = current && newsTopic(current);
  const link = current && newsAction(current);
  const offer = current?.offerId;
  const live = offer && pending.find(o=>o.id===offer);
  const articleTeams = current ? resolveTeams(current.clubIds) : [];
  const outlet = current ? newsOutlet(current) : undefined;
  const paragraphs = current ? current.body.split(/\n\n+/).filter(Boolean) : [];
  const isFixture = current?.category === 'match' || current?.category === 'cup';

  return <View style={s.root}>
    <View style={s.header}>
      <NewsIcon size={19} color="#5CE1B8"/>
      <Text style={s.title}>Notícias</Text>
      <Text style={s.small}>{unread===0?'Em dia':unread===1?'1 não lida':unread+' não lidas'}</Text>
      {unread>0 && <Pressable accessibilityRole="button" onPress={onReadAll} style={s.readAll}>
        <Text style={s.link}>Marcar todas como lidas</Text>
      </Pressable>}
    </View>
    <View style={s.tabs}>
      {sections.map(label=>{
        const selected=section===label;
        return <Pressable key={label} accessibilityRole="tab" accessibilityState={{selected}}
          style={[s.tab,selected && s.active]} onPress={()=>{
            if (selected) return;
            setSection(label);
            const first=news.find(n=>label==='Todas'||newsTopic(n).section===label);
            if (first) onSelect(first.id);
          }}>
          <Text style={[s.tabText,selected && s.link]}>{label}</Text>
        </Pressable>;
      })}
    </View>
    {!current ? <Text style={s.empty}>Nenhuma notícia nesta categoria.</Text> :
      <View style={s.columns}>
        <FlatList key={section} ref={list}
          initialScrollIndex={Math.max(0,items.indexOf(current))}
          getItemLayout={(_,index)=>({length:ITEM_HEIGHT,offset:index*ITEM_HEIGHT,index})} style={s.list} data={items} extraData={current.id}
          initialNumToRender={6} windowSize={4} keyExtractor={keyForNews}
          renderItem={({item})=>{
            const meta=newsTopic(item);
            const selected=item.id===current.id;
            const priority=(item.category==='scouting'||!!item.negotiationId||!!item.watchId)&&!item.read ||
              !!item.offerId && pending.some(o=>o.id===item.offerId);
            const rowOutlet=newsOutlet(item);
            return <Pressable accessibilityRole="button" accessibilityState={{selected}}
              onPress={()=>onSelect(item.id)}
              style={({pressed})=>[s.item,selected && s.chosen,pressed && s.pressed]}>
              <View style={s.meta}>
                {priority ? <Text style={s.priority}>!</Text> : !item.read && <View style={s.dot}/>}
                {rowOutlet ? (
                  <Text style={[s.outletMini,{color:rowOutlet.color}]}>{rowOutlet.badge}</Text>
                ) : null}
                <Text numberOfLines={1} style={[s.tag,{color:meta.color}]}>
                  {(item.kicker || meta.label).toUpperCase()}
                </Text>
                <Text style={s.date}>{stamp(item)}</Text>
              </View>
              <Text style={[s.headline,!item.read && s.bold]} numberOfLines={2}>{item.title}</Text>
            </Pressable>;
          }}/>
        <View style={s.reader}>
          <View style={[s.accentStripe,{backgroundColor:topic.color}]}/>
          <ScrollView key={current.id} style={s.article} contentContainerStyle={s.content}>
            <View style={s.editorialTop}>
              <View style={[s.kickerPill,{borderColor:topic.color+'55',backgroundColor:topic.color+'1A'}]}>
                <Text style={[s.kickerText,{color:topic.color}]}>
                  {(current.kicker || topic.label).toUpperCase()}
                </Text>
              </View>
              {articleTeams.length > 0 && (
                <View style={s.crestStrip}>
                  <TeamCrest team={articleTeams[0]} size={24}/>
                  {articleTeams.length === 1 ? (
                    <Text style={s.crestLabel}>{articleTeams[0].shortName}</Text>
                  ) : (
                    <>
                      <Text style={s.crestSep}>{isFixture ? '×' : '·'}</Text>
                      <TeamCrest team={articleTeams[1]} size={24}/>
                    </>
                  )}
                </View>
              )}
            </View>

            <Text style={s.articleTitle}>{current.title}</Text>

            {!!current.subtitle && (
              <Text style={s.subtitle}>{current.subtitle}</Text>
            )}

            <View style={s.bylineRow}>
              <Text style={s.byline}>
                Por <Text style={[s.bylineAuthor, outlet && {color:outlet.color}]}>{outlet?.name || current.source || 'Redação FootSIM'}</Text>
                {'  ·  '}{stamp(current)}
                {current.round ? `  ·  Rodada ${current.round}` : ''}
              </Text>
            </View>

            <View style={s.bodyBlock}>
              {paragraphs.map((paragraph, idx) => (
                <Text
                  key={idx}
                  selectable
                  style={[s.body, idx === 0 && s.leadParagraph]}
                >
                  {paragraph}
                </Text>
              ))}
            </View>

            {!!current.quote && (
              <View style={[s.quoteCard,{borderLeftColor:topic.color}]}>
                <Text style={s.quoteText}>“{current.quote.text}”</Text>
                <Text style={s.quoteAuthor}>— {current.quote.author}</Text>
              </View>
            )}

            {offer && (
              <View style={[s.offerStatus, live ? s.offerLive : s.offerClosed]}>
                <View style={[s.statusDot,{backgroundColor:live ? '#5CE1B8' : '#64748B'}]}/>
                <Text style={[s.statusText, live && s.statusTextLive]}>
                  {live ? live.decisionOn?'Aguardando acordo contratual':'Proposta ativa · Aguardando sua resposta' : 'Proposta encerrada'}
                </Text>
              </View>
            )}
          </ScrollView>
          <View style={s.footer}>
            <Pressable accessibilityRole="button" onPress={()=>onGo(link.tab,(live?live.id:undefined)??current.negotiationId??current.scoutPlayerId??(current.marketTab==='buscar'?current.watchId:undefined))}
              style={({pressed})=>[s.button,pressed && s.pressed]}>
              <Text style={s.buttonText}>{link.action}  →</Text>
            </Pressable>
            {unread>0 && <Pressable hitSlop={5} onPress={()=>{
              const next=news.find(n=>!n.read);
              if(next){
                if(section==='Todas') list.current?.scrollToIndex({index:news.indexOf(next),viewPosition:.4});
                setSection('Todas');
                onSelect(next.id);
              }
            }}><Text style={s.link}>Próxima não lida</Text></Pressable>}
          </View>
        </View>
      </View>}
  </View>;
}

const s=StyleSheet.create({
  root:{flex:1,gap:7},
  header:{flexDirection:'row',alignItems:'center',gap:9,minHeight:30},
  title:{fontSize:18,fontFamily:'Outfit_800ExtraBold',color:'#F8FAFC'},
  small:{fontSize:11,color:'#9EB1C7',fontFamily:'Outfit_500Medium'},
  readAll:{marginLeft:'auto',paddingVertical:7},
  link:{color:'#5CE1B8',fontSize:11,fontFamily:'Outfit_700Bold'},
  tabs:{flexDirection:'row',borderBottomWidth:1,borderColor:'#24374F'},
  tab:{paddingVertical:8,paddingHorizontal:10,borderBottomWidth:2,borderBottomColor:'transparent'},
  tabText:{fontFamily:'Outfit_600SemiBold',fontSize:11,color:'#9EB1C7'},
  active:{borderBottomColor:'#5CE1B8'},
  columns:{flex:1,flexDirection:'row',gap:10},
  list:{width:'39%',flexGrow:0},
  item:{height:ITEM_HEIGHT,paddingVertical:8,paddingHorizontal:10,borderLeftWidth:3,borderLeftColor:'transparent',
    justifyContent:'center',gap:5,borderBottomWidth:1,borderBottomColor:'#1A2A40'},
  chosen:{backgroundColor:'#192F42',borderLeftColor:'#5CE1B8',borderRadius:6},
  pressed:{opacity:.68},
  meta:{flexDirection:'row',alignItems:'center',gap:6},
  priority:{color:'#FCD34D',fontSize:12,fontFamily:'Outfit_800ExtraBold'},
  dot:{height:6,width:6,borderRadius:3,backgroundColor:'#5CE1B8'},
  outletMini:{fontSize:9,fontFamily:'Outfit_800ExtraBold',letterSpacing:.3},
  tag:{fontSize:9,fontFamily:'Outfit_800ExtraBold',letterSpacing:.5,flexShrink:1},
  date:{color:'#98ABC1',fontSize:10,fontFamily:'Outfit_500Medium',marginLeft:'auto'},
  headline:{fontFamily:'Outfit_500Medium',color:'#C0D0E2',lineHeight:16,fontSize:12},
  bold:{color:'#F8FAFC',fontFamily:'Outfit_700Bold'},
  reader:{flex:1,backgroundColor:'#111E2E',borderRadius:12,overflow:'hidden',borderWidth:1,borderColor:'#203349'},
  accentStripe:{height:3,width:'100%'},
  article:{flex:1,paddingHorizontal:16},
  content:{gap:10,paddingVertical:14},
  editorialTop:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8},
  kickerPill:{paddingVertical:3,paddingHorizontal:8,borderRadius:5,borderWidth:1},
  kickerText:{fontSize:9.5,fontFamily:'Outfit_800ExtraBold',letterSpacing:.8},
  crestStrip:{flexDirection:'row',alignItems:'center',gap:6,backgroundColor:'#17283D',
    paddingVertical:4,paddingHorizontal:8,borderRadius:8,borderWidth:1,borderColor:'#253B55'},
  crestLabel:{color:'#D6E3F2',fontSize:10,fontFamily:'Outfit_700Bold'},
  crestSep:{color:'#7D93AC',fontSize:11,fontFamily:'Outfit_700Bold'},
  articleTitle:{fontFamily:'Outfit_800ExtraBold',color:'#F8FAFC',fontSize:19,lineHeight:24},
  subtitle:{fontFamily:'Outfit_500Medium',color:'#B8CBE0',fontSize:13,lineHeight:18},
  bylineRow:{borderTopWidth:1,borderBottomWidth:1,borderColor:'#1E3148',paddingVertical:6},
  byline:{fontSize:10.5,color:'#8FA5BE',fontFamily:'Outfit_500Medium'},
  bylineAuthor:{color:'#D8E6F4',fontFamily:'Outfit_700Bold'},
  bodyBlock:{gap:10},
  body:{fontSize:13,lineHeight:20,color:'#C7D7E7',fontFamily:'Outfit_400Regular'},
  leadParagraph:{color:'#E3EDF8',fontFamily:'Outfit_500Medium'},
  quoteCard:{backgroundColor:'#162537',borderLeftWidth:3,borderRadius:6,paddingVertical:10,paddingHorizontal:12,gap:5},
  quoteText:{fontSize:12.5,lineHeight:18,color:'#E7F1FA',fontFamily:'Outfit_600SemiBold'},
  quoteAuthor:{fontSize:10.5,color:'#94ABC4',fontFamily:'Outfit_500Medium'},
  offerStatus:{flexDirection:'row',alignItems:'center',gap:7,alignSelf:'flex-start',
    paddingVertical:5,paddingHorizontal:10,borderRadius:6,borderWidth:1},
  offerLive:{backgroundColor:'rgba(92,225,184,0.12)',borderColor:'rgba(92,225,184,0.35)'},
  offerClosed:{backgroundColor:'rgba(100,116,139,0.12)',borderColor:'rgba(100,116,139,0.3)'},
  statusDot:{width:6,height:6,borderRadius:3},
  statusText:{fontSize:11,color:'#9EB1C7',fontFamily:'Outfit_600SemiBold'},
  statusTextLive:{color:'#5CE1B8'},
  footer:{borderTopWidth:1,borderTopColor:'#24374F',flexDirection:'row',alignItems:'center',
    justifyContent:'space-between',flexWrap:'wrap',gap:8,paddingVertical:9,paddingHorizontal:16,backgroundColor:'#0F1B2A'},
  button:{backgroundColor:'#5CE1B8',paddingVertical:9,paddingHorizontal:13,borderRadius:7},
  buttonText:{fontSize:11,fontFamily:'Outfit_700Bold',color:'#09271F'},
  empty:{color:'#9EB1C7',alignSelf:'center',marginTop:35,fontSize:13},
});
