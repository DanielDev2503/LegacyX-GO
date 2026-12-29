import { mount } from 'svelte';
import AppRoot from './AppRoot.svelte';
import { registerGlobalErrorHandlers } from './controllers/utils/globalErrorHandlers';

registerGlobalErrorHandlers();

const target = document.getElementById('app');
if (!target) {
  throw new Error('Elemento #app no encontrado en el DOM');
}

target.replaceChildren();
const app = mount(AppRoot, { target });

export default app;
