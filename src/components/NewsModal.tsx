import React from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { NewsItem } from '../engine/seasonEngine';
import {
  BallIcon,
  BoltIcon,
  MedicalIcon,
  NewsIcon,
  TargetIcon,
  TrophyIcon,
} from './Icons';

interface NewsModalProps {
  visible: boolean;
  news: NewsItem[];
  onClose: () => void;
}

function renderNewsIcon(category: NewsItem['category']) {
  switch (category) {
    case 'injury':
      return <MedicalIcon size={15} color="#FB923C" />;
    case 'training':
      return <BoltIcon size={15} color="#5CE1B8" />;
    case 'cup':
      return <TrophyIcon size={15} color="#FACC15" />;
    case 'board':
      return <TargetIcon size={15} color="#38BDF8" />;
    case 'match':
    default:
      return <BallIcon size={15} color="#E2E8F0" />;
  }
}

export function NewsModal({ visible, news, onClose }: NewsModalProps) {
  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <View style={styles.card}>
          <View style={styles.header}>
            <View style={styles.headerTitleRow}>
              <NewsIcon size={18} color="#5CE1B8" />
              <Text style={styles.title}>Notícias da Temporada</Text>
            </View>
            <Pressable onPress={onClose} style={styles.closeBtn}>
              <Text style={styles.closeTxt}>Fechar</Text>
            </Pressable>
          </View>

          <ScrollView
            style={styles.list}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
          >
            {news.length === 0 ? (
              <Text style={styles.empty}>
                Nenhuma notícia registrada ainda. Avance rodadas para receber
                manchetes do clube.
              </Text>
            ) : (
              news.map((item) => (
                <View key={item.id} style={styles.row}>
                  <View style={styles.iconWrap}>
                    {renderNewsIcon(item.category)}
                  </View>
                  <View style={styles.body}>
                    <View style={styles.rowTop}>
                      <Text style={styles.rowTitle} numberOfLines={1}>
                        {item.title}
                      </Text>
                      <Text style={styles.roundTag}>R{item.round}</Text>
                    </View>
                    <Text style={styles.rowBody}>{item.body}</Text>
                  </View>
                </View>
              ))
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(6, 11, 19, 0.84)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 18,
  },
  card: {
    width: '100%',
    maxWidth: 520,
    maxHeight: '85%',
    backgroundColor: '#111C2D',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    padding: 16,
    gap: 10,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 16,
  },
  closeBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  closeTxt: {
    color: '#94A3B8',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 12,
  },
  list: {
    maxHeight: 340,
  },
  listContent: {
    gap: 7,
  },
  empty: {
    color: '#64748B',
    fontFamily: 'Outfit_400Regular',
    fontSize: 12,
    paddingVertical: 12,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: '#0C1524',
    borderRadius: 9,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
    padding: 10,
  },
  iconWrap: {
    width: 28,
    height: 28,
    borderRadius: 7,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    flex: 1,
    gap: 2,
  },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  rowTitle: {
    flex: 1,
    color: '#F8FAFC',
    fontFamily: 'Outfit_700Bold',
    fontSize: 12.5,
  },
  roundTag: {
    color: '#5CE1B8',
    fontFamily: 'Outfit_700Bold',
    fontSize: 10,
  },
  rowBody: {
    color: '#94A3B8',
    fontFamily: 'Outfit_400Regular',
    fontSize: 11,
    lineHeight: 15,
  },
});
