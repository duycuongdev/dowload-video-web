import './style.css';
import { mountImageSharpener } from './pages/imageSharpener';
import { mountVideoDownloader } from './pages/videoDownloader';

type Route = 'video' | 'sharpen';

const pageRoot = document.querySelector<HTMLElement>('#page-root')!;
const navTabs = document.querySelectorAll<HTMLButtonElement>('.nav-tab');

function getRouteFromHash(): Route {
  const hash = window.location.hash.replace(/^#\/?/, '').toLowerCase();
  return hash === 'sharpen' ? 'sharpen' : 'video';
}

function renderRoute(route: Route): void {
  navTabs.forEach((tab) => {
    tab.classList.toggle('active', tab.dataset.route === route);
  });

  if (route === 'sharpen') {
    mountImageSharpener(pageRoot);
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

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}
});

renderRoute(getRouteFromHash());

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}
