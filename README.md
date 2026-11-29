# ARCHI-MED INTELLIGENCE

Plateforme académique intégrée pour explorer un sujet de PFE en architecture, rechercher des références, organiser le travail, rédiger le mémoire et gérer les fichiers.

**Aucun sujet de PFE n'est imposé.** Le titre définitif reste vide jusqu'à la décision de l'étudiante. Le plan de travail est une trame générale modifiable.

## 1. Fonctionnalités de cette première version

- Landing page et espace privé.
- Interface en français, arabe (RTL) et anglais.
- Profil académique préconfiguré : Asma Abdessamia, Master 2 Architecture, Architecture, Technologie et Environnement, année 2026–2027, encadrant Yacine Rahman.
- Découverte du sujet : enregistrer et comparer des pistes, problématiques, domaines et pistes d'innovation.
- Recherche bibliographique Crossref côté serveur, affichage de métadonnées et liens DOI/éditeur.
- Bibliothèque personnelle de références, marquage manuel des références vérifiées, partage sélectif.
- Plan de travail général avec phases et tâches modifiables.
- Éditeur de chapitres avec sauvegarde dans la base de données, notes et partage sélectif.
- Fiche d'analyse architecturale et urbaine.
- Espace innovation et Startup.
- Coffre documentaire avec téléversement, téléchargement, catégories et partage sélectif.
- Assistant IA optionnel, activé uniquement lorsqu'une clé API est configurée côté serveur.
- Lien d'invitation séparé pour l'encadrant, à usage unique et expirant après 14 jours.
- Commentaires de l'encadrant.
- Export ZIP de la base de données et des fichiers stockés.

## 2. Prérequis Windows

1. Installer **Node.js LTS (version 20 ou supérieure)** depuis https://nodejs.org/
2. Installer **Visual Studio Code** depuis https://code.visualstudio.com/
3. Extraire le ZIP dans un dossier simple, par exemple `Documents\ARCHI-MED-INTELLIGENCE`.
4. Ouvrir ce dossier dans VS Code : `File` → `Open Folder`.
5. Dans VS Code : `Terminal` → `New Terminal`.

Vérifier Node.js et npm :

```powershell
node -v
npm -v
```

Les deux commandes doivent afficher des numéros de version.

## 3. Installer les dépendances

Dans le terminal VS Code, vérifier que le chemin courant est le dossier du projet. Puis exécuter :

```powershell
npm install
```

Cette commande télécharge les bibliothèques listées dans `package.json`. Il faut une connexion Internet lors de la première installation.

Si l'installation de `better-sqlite3` échoue sous Windows, installez une version LTS récente de Node.js, fermez puis rouvrez VS Code et relancez `npm install`. Ne supprimez pas le dossier du projet.

## 4. Première ouverture

Au premier démarrage, le serveur crée la base SQLite dans `data/workspace.sqlite` et génère un lien propriétaire privé.

Lancer :

```powershell
npm start
```

Dans le terminal, le serveur affiche une URL semblable à :

```text
http://localhost:3000/?access=...
```

Ouvrir **l'URL complète affichée dans votre terminal**. Une copie du lien est aussi écrite dans `.owner-access.txt`.

**Important :** le lien propriétaire est une clé d'accès. Toute personne qui le possède peut entrer dans l'espace propriétaire. Ne l'envoyez pas au superviseur et ne le publiez pas. Le superviseur reçoit un lien distinct depuis `Espace encadrant`.

Pour arrêter le serveur : `Ctrl + C` dans le terminal.

Pour relancer plus tard :

```powershell
npm start
```

## 5. Configurer l'assistant IA (facultatif)

1. Copier `.env.example` vers un nouveau fichier nommé `.env`.
2. Ajouter votre clé fournisseur dans `OPENAI_API_KEY`.
3. Garder la clé uniquement dans `.env`, côté serveur.
4. Redémarrer le serveur.

Exemple :

```env
OPENAI_API_KEY=VOTRE_CLE_API
OPENAI_MODEL=gpt-4.1-mini
```

Une clé API peut engendrer des coûts facturés par le fournisseur. La plateforme ne contient pas de clé préinstallée.

## 6. Données, cloud et sauvegarde

En local, les données sont stockées dans `data/workspace.sqlite` et les fichiers dans `data/uploads/`.

Pour accéder à la même base depuis plusieurs ordinateurs, le serveur doit être déployé sur un hébergement accessible sur Internet avec **stockage persistant**. Une simple copie du dossier HTML ou une URL locale `localhost` ne suffit pas.

Avant un usage réel multi-appareils :
- choisir un hébergeur et configurer un volume/disque persistant pour `data/`;
- configurer `BASE_URL` avec l'URL HTTPS publique;
- activer HTTPS;
- protéger l'accès au serveur et aux sauvegardes;
- mettre en place une sauvegarde automatique indépendante;
- tester la restauration d'une archive;
- prévoir une analyse antivirus/quarantaine des fichiers avant usage professionnel.

Cette version utilise SQLite et un stockage local sur disque. Elle n'est pas encore une architecture multi-serveur avec PostgreSQL/PostGIS ou stockage objet S3. Pour un déploiement à grande échelle, il faudra migrer la base et le stockage vers des services managés adaptés.

## 7. Partager avec l'encadrant

1. Ouvrir `Espace encadrant`.
2. Cliquer sur `Créer un lien d'invitation`.
3. Copier le lien produit et l'envoyer à l'encadrant.
4. Ne jamais envoyer le lien propriétaire.

Le lien superviseur est à usage unique et expire après 14 jours. Il permet de consulter les éléments explicitement partagés et de laisser des commentaires. Le partage d'un chapitre ou d'un fichier doit être activé par l'étudiante.

## 8. Sauvegarder le projet

Dans `Profil & paramètres` ou en haut de la page, cliquer sur `Télécharger ma sauvegarde`.

L'archive ZIP contient :
- un export JSON des données de l'espace;
- les fichiers téléversés.

Conserver cette archive sur un autre support (ordinateur externe ou disque de sauvegarde). L'archive de sauvegarde n'est pas chiffrée dans cette version : conservez-la dans un emplacement sûr.

## 9. Limites honnêtes de cette version

- Les résultats Crossref sont des métadonnées bibliographiques, pas une validation scientifique de l'article.
- L'assistant IA exige une clé API et une connexion Internet.
- L'éditeur de mémoire est un éditeur web léger. Il ne remplace pas encore Microsoft Word pour les mises en page complexes, notes de bas de page avancées, styles automatiques et export DOCX/PDF professionnel.
- Les fichiers DWG, RVT, IFC, SKP et autres formats peuvent être stockés et téléchargés, mais pas tous prévisualisés ou édités dans le navigateur.
- L'analyse antivirus, le chiffrement des sauvegardes, la récupération de compte et le partage avancé par chapitre nécessitent des développements supplémentaires.
- L'application ne prétend pas être déployée publiquement tant qu'un hébergement et une URL HTTPS n'ont pas été configurés et testés.

## 10. Dépannage courant

### `node` n'est pas reconnu
Node.js n'est pas installé correctement ou VS Code n'a pas été redémarré après installation. Fermez VS Code, rouvrez-le et testez `node -v`.

### `Cannot find module`
Vérifiez que le terminal est dans le dossier qui contient `package.json`, puis exécutez `npm install`.

### Le port 3000 est déjà utilisé
Fermez l'autre serveur ou changez `PORT=3001` dans `.env`, puis relancez `npm start`.

### La page ne s'ouvre pas
Vérifiez que le terminal affiche `ARCHI-MED INTELLIGENCE running on http://localhost:3000` et utilisez le lien complet avec `?access=...` affiché lors du premier démarrage.

### J'ai perdu le lien propriétaire
Ne supprimez pas `.owner-access.txt` tant que vous n'avez pas configuré une procédure de rotation sécurisée. Si ce fichier est perdu, il faudra mettre en place une procédure de récupération côté serveur.

---

**Conseil :** travaillez progressivement. Gardez une copie du dossier et une sauvegarde ZIP avant toute modification importante.
