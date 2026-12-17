import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import DesktopApp from './DesktopApp';
import {createTheme, MantineProvider} from '@mantine/core';
import '@mantine/core/styles.css';
import './desktop.css';

const theme = createTheme({
  primaryColor: 'dark',
  defaultRadius: 'md',
  fontFamily: "'Google Sans Flex', system-ui, -apple-system, sans-serif",
  fontFamilyMonospace: "'Google Sans Code', ui-monospace, Menlo, Consolas, monospace",
  colors: {
    dark: [
      '#f8f4ee',
      '#f3eee7',
      '#e7dfd5',
      '#c8bdb2',
      '#998c82',
      '#6d5e54',
      '#46362c',
      '#2a1309',
      '#1a0e08',
      '#140a05',
    ],
  },
});

const root = document.getElementById('root');
if (!root) throw new Error('The desktop root element is missing.');
createRoot(root).render(
  <StrictMode>
    <MantineProvider forceColorScheme="light" theme={theme}>
      <DesktopApp />
    </MantineProvider>
  </StrictMode>
);
