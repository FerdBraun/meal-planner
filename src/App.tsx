import type React from 'react';
import { HashRouter, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { applyUpdate, useUpdateAvailable } from './pwa';
import { Icon } from './components/ui';
import MenuPage from './pages/MenuPage';
import PantryPage from './pages/PantryPage';
import RecipeEditPage from './pages/RecipeEditPage';
import RecipePage from './pages/RecipePage';
import RecipesPage from './pages/RecipesPage';
import SettingsPage from './pages/SettingsPage';
import ShoppingPage from './pages/ShoppingPage';

const NAV = [
  { to: '/', label: 'Меню', icon: 'menu', end: true },
  { to: '/recipes', label: 'Рецепты', icon: 'recipes' },
  { to: '/shopping', label: 'Покупки', icon: 'cart' },
  { to: '/pantry', label: 'Запасы', icon: 'pantry' },
  { to: '/settings', label: 'Настройки', icon: 'settings' },
];

export default function App() {
  return (
    <HashRouter>
      <main className="app">
        <Guarded>
        <Routes>
          <Route path="/" element={<MenuPage />} />
          <Route path="/recipes" element={<RecipesPage />} />
          <Route path="/recipes/new" element={<RecipeEditPage />} />
          <Route path="/recipes/:id" element={<RecipePage />} />
          <Route path="/recipes/:id/edit" element={<RecipeEditPage />} />
          <Route path="/shopping" element={<ShoppingPage />} />
          <Route path="/pantry" element={<PantryPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </Guarded>
      </main>
      <UpdateBanner />
      <nav className="nav no-print">
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end}>
            <Icon name={n.icon} />
            {n.label}
          </NavLink>
        ))}
      </nav>
    </HashRouter>
  );
}

/** Ошибка на одном экране не роняет приложение; переход на другую вкладку сбрасывает её. */
function Guarded({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation();
  return <ErrorBoundary resetKey={pathname}>{children}</ErrorBoundary>;
}

function UpdateBanner() {
  const available = useUpdateAvailable();
  if (!available) return null;
  return (
    <div className="update-banner no-print" role="status">
      <span>Есть новая версия приложения</span>
      <button className="btn-primary btn-small" onClick={applyUpdate}>Обновить</button>
    </div>
  );
}
