import React from 'react';
import { Image, StyleSheet, View } from 'react-native';

interface BackgroundTextureProps {
  primaryColor: string;
}

const TEXTURE_SOURCE = require('../../assets/textures/bg-texture.jpg');

export function BackgroundTexture({ primaryColor }: BackgroundTextureProps) {
  const isDark = primaryColor.toLowerCase() === '#000000';

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Image
        source={TEXTURE_SOURCE}
        resizeMode="cover"
        style={[
          styles.image,
          { opacity: isDark ? 0.10 : 0.12 },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  image: {
    width: '100%',
    height: '100%',
  },
});
