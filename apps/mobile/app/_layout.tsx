import React from 'react';
import Head from 'expo-router/head';
import { Slot } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Frame } from '../src/components/Frame';
export default function Layout() {
  return (
    <SafeAreaProvider>
      <SafeAreaView style={{ flex: 1, backgroundColor: '#F7F6F2' }} edges={['top', 'left', 'right']}>
        <Head>
          <title>STYLIM · Kişisel giyinme odan</title>
          <meta
            name="description"
            content="Kişisel giyinme odan. Fotoğraf görünümündeki demo model üzerinde kombinlerini keşfet."
          />
        </Head>
        <StatusBar style="dark" />
        <Frame>
          <Slot />
        </Frame>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
