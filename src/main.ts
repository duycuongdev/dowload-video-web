import './style.css';
import { mountImageSharpener } from './pages/imageSharpener';
import { mountMp3Converter } from './pages/mp3Converter';
import { mountVideoDownloader } from './pages/videoDownloader';

type Route = 'video' | 'sharpen' | 'mp3';

const pageRoot = document.querySelector<HTMLElement>('#page-root')!;
const navTabs = document.querySelectorAll<HTMLButtonElement>('.nav-tab');

function getRouteFromHash(): Route {
  const hash = window.location.hash.replace(/^#\/?/, '').toLowerCase();
  if (hash === 'sharpen') return 'sharpen';
  if (hash === 'mp3') return 'mp3';
  return 'video';
}

function renderRoute(route: Route): void {
  navTabs.forEach((tab) => {
    tab.classList.toggle('active', tab.dataset.route === route);
  });

  if (route === 'sharpen') {
    mountImageSharpener(pageRoot);
  } else if (route === 'mp3') {
    mountMp3Converter(pageRoot);
  } else {
    mountVideoDownloader(pageRoot);
  }
}

navTabs.forEach((tab) => {
  tab.addEventListener('click', () => {
    const route = (tab.dataset.route as Route) || 'video';
    window.location.hash = `#/${route}`;
  });
});

window.addEventListener('hashchange', () => {
  renderRoute(getRouteFromHash());
});

renderRoute(getRouteFromHash());

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}
