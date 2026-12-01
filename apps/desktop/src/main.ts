import { mount } from 'svelte';
import App from './App.svelte';
import './styles.css';
import { isLinuxRuntime } from './lib/bridge/desktop';

if (isLinuxRuntime()) document.documentElement.classList.add('linux-app');

const target = document.getElementById('app');

if (!target) {
  throw new Error('Dino shell mount point was not found');
}

mount(App, { target });
