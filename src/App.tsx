import { HashRouter, NavLink, Navigate, Route, Routes } from 'react-router-dom';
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
      </main>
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
