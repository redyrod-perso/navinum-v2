import React from 'react';
import { createRoot } from 'react-dom/client';
import Editeur from './Editeur.jsx';
import '../styles.css';
import './editeur.css';

// Éditeur dédié (#412), page ouverte par l'admin (onglet « Éditeur du jeu ») : sans lancement ni joueur.
const api = new window.NavinumAPI();
createRoot(document.getElementById('editeur')).render(<Editeur api={api} />);
