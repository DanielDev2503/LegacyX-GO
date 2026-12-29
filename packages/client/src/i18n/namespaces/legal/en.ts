import type { LegalDict } from '../../types.js';

export const legalEn: LegalDict = {
  deleteConfirmWord: 'DELETE',
  centerTitle: 'LEGAL CENTER',
  ownerLabel: 'Operator: {owner}',
  contactLabel: 'Contact: {email}',
  updatedLabel: 'Updated: {date}',
  playCta: 'Play',
  homeLink: 'Home',
  docsNavAria: 'Legal documents',
  officialDomainLabel: 'Official service domain:',
  discordSupport: 'Discord Support',
  cookiePrefsHeading: 'Technical & Local Storage Preferences',
  cookieEssentialLabel: 'Strictly necessary (Session, WebRTC & Rules)',
  cookieFunctionalLabel: 'Functional (Kits, audio, camera, HUD & gamepad)',
  cookieAnalyticsLabel: 'Aggregated performance metrics without cross-site tracking',
  cookieSaveBtn: 'Save preferences',
  cookieSavedBtn: '✓ Preferences saved',
  rightsDeleteHeading: 'Direct account deletion tool',
  rightsDeleteDesc:
    'Sign in and permanently erase your account and associated data immediately using our official self-service tool.',
  rightsDeleteCta: 'Go to Permanently Delete My Account →',
  deletePageBrandTitle: 'ACCOUNT DELETION',
  deletePageBrandSub: '/delete-account · Immediate & permanent process',
  deletePagePrivacyLink: 'Privacy',
  deletePagePlayLink: 'Go to game',
  deletePageBadge: 'SELF-SERVICE · GDPR / PLAY STORE / APP STORE',
  deletePageHeading: 'Delete my {appName} account',
  deletePageLead:
    'Use this page to permanently delete your official account and all associated server data immediately.',
  deletePageRemovedHeading: 'What is permanently deleted',
  deletePageRemovedItems: [
    'Public profile, unique username, role, and account preferences.',
    'Custom profile picture (PFP) and equipped cosmetics.',
    'ELO rating, global match statistics, level history, XP, and prestige.',
    'Item inventory, Legacy Credits, missions, and achievements.',
    'Cloud replays, social relationships, messages, and Auth login credentials.'
  ],
  deletePageNotesHeading: 'Important notes before confirming',
  deletePageNotesItems: [
    'Irreversible action: once deleted, your account, ELO, and cosmetics cannot be recovered.',
    'Clubs: if you are president of a club with other members, leadership transfers to the captain or oldest member; if you were the only member, the club is deleted.',
    'Guest accounts (inv_*): do not create a server account or store personal data; simply sign out or clear your browser storage.'
  ],
  deletePageSupportBefore:
    'Lost access to your email or need manual assistance? Email us from your registered address at',
  deletePageSupportSubject: 'Account Deletion Request - LegacyX-GO',
  deletePageSuccessPill: 'ACCOUNT DELETED',
  deletePageSuccessHeading: 'Your account has been permanently deleted.',
  deletePageSuccessBody:
    'We have revoked your active session and erased your profile, stats, cloud replays, and login credentials.',
  deletePageBackHome: 'Back to home',
  deletePageGoPlay: 'Go to LegacyX-GO',
  deletePageConfirmPill: 'CONFIRMATION REQUIRED',
  deletePageConfirmHeading: 'Confirm permanent deletion',
  deletePageActiveAccount: 'Active account',
  deletePageEmailLabel: 'Email',
  deletePageSwitchAccount: 'Switch account',
  deletePageTypePrompt: 'Type {word} to confirm permanent deletion:',
  deletePageConfirmBtn: 'PERMANENTLY DELETE MY ACCOUNT',
  deletePageDeletingBtn: 'Deleting account...',
  deletePageSignInPill: 'SIGN-IN REQUIRED',
  deletePageSignInHeading: 'Sign in to delete your account',
  deletePageSignInBody:
    'For your security, verify your identity with Google or your email and password before proceeding.',
  deletePageOrGoogle: 'or if you created your account with Google',
  deletePageGoogleBtn: 'Continue with Google',
  deletePageIdentifierLabel: 'Email or username',
  deletePagePasswordLabel: 'Password',
  deletePageSignInBtn: 'Sign in',
  deletePageSigningInBtn: 'Signing in...',
  devlogNavHome: 'Home',
  devlogNavGuides: 'Guides',
  devlogNavDevlog: 'Devlog',
  devlogNavAbout: 'About',
  devlogNavContact: 'Contact',
  devlogNavPlay: 'Play',
  devlogBadge: 'DEVLOG & PATCH NOTES',
  devlogHubTitle: 'LegacyX-GO Engineering Devlog & Release Notes',
  devlogHubLead:
    'Open engineering notes covering our deterministic 60 Hz physics engine, WebRTC P2P netcode, and performance updates.',
  devlogReadMore: 'Read article →',
  devlogMinRead: '{minutes} min read',
  devlogMorePosts: 'More engineering & release articles',
  devlogRecommendedGuides: 'Recommended technical guides',
  devlogCtaTitle: 'Test these updates in a live match',
  devlogCtaDesc: 'Jump in as a guest in 1 click for free practice, 3v3 vs bots, or P2P rooms.',
  devlogCtaBtn: 'PLAY NOW',
  documents: [
    {
      id: 'privacy',
      shortLabel: 'Privacy',
      title: 'Global Privacy Policy',
      summary:
        'Transparent compliance with GDPR (EEA/UK), CCPA/CPRA (California), LGPD (Brazil), and Colombia Law 1581 of 2012.',
      sections: [
        {
          heading: '1. Data Controller',
          paragraphs: [
            'The controller responsible for personal data associated with LegacyX-GO is Daniel Sanchez, an independent operator based in Colombia.',
            'Official contact, support, and privacy rights channel: soporte@legacyxgo.com. Last updated: 2026-12-28.'
          ]
        },
        {
          heading: '2. Data Collected and Purposes',
          paragraphs: [
            'Registered accounts (Supabase Auth / PostgreSQL): unique user ID, verified email address, username, competitive role, ELO rating, match statistics (goals, assists, saves, MVPs), and optional cloud replays (.lxr.gz).',
            'Guest Mode: requires no email or database registration; temporary "inv_" nicknames and local technical preferences stay solely on your device.',
            'Google Sign-In (OAuth): we request only your basic identity and verified email address to authenticate your official account; we never access contacts, files, or calendars.'
          ]
        },
        {
          heading: '3. WebRTC P2P Networking & Temporary IP Visibility',
          paragraphs: [
            'LegacyX-GO uses peer-to-peer WebRTC connections for low-latency real-time gameplay, assisted by our signaling server and STUN/TURN relays (including Metered.ca relays when network topology requires relaying).',
            'IMPORTANT NOTICE: When joining a P2P multiplayer room without a relay-only TURN route, standard ICE/WebRTC protocols may temporarily exchange your public IP address with the room host or peers to establish a direct route. By creating or joining a room you acknowledge this standard WebRTC behavior.'
          ]
        },
        {
          heading: '4. Children & International Compliance',
          paragraphs: [
            'This service is intended for users aged 13 or older (or 16 or older in EEA/UK jurisdictions where required by GDPR, unless verifiable parental consent is provided).',
            'We do not sell or share personal data with data brokers (no "sale" or "sharing" under CCPA/CPRA), nor do we run ad profiling on minors.'
          ]
        },
        {
          heading: '5. Your Privacy Rights (GDPR, CCPA, LGPD, Law 1581)',
          paragraphs: [
            'You may access your profile, update preferences, request a portable copy, or permanently delete your official account anytime from Settings > Account > "Permanently delete my account" or by emailing soporte@legacyxgo.com.',
            'We retain your data while your account remains active. Upon deletion, we erase your auth user, profile, leaderboard stats, and associated cloud replays.'
          ]
        },
        {
          heading: '6. Third-Party Advertising (Google AdSense & Google AdMob)',
          paragraphs: [
            'To keep LegacyX-GO free, we may display ads served by Google AdSense (Web) and Google AdMob (Android app). We never display intrusive ads during an active match.',
            'These providers may use cookies, local storage, or device advertising identifiers (such as Android Advertising ID / AAID) to serve relevant or non-personalized ads, cap frequency, and prevent fraud. Rewarded ads are 100% optional and grant Legacy Credits only after completion.',
            'You can manage or opt out of Google ad personalization at https://adssettings.google.com or via your browser or Android privacy settings.'
          ]
        },
        {
          heading: '7. Analytics & Performance Measurement (GA4 & Firebase Analytics)',
          paragraphs: [
            'LegacyX-GO uses Google Analytics 4 (Web) and Google Analytics for Firebase (Android) to collect aggregated, anonymous usage, navigation, retention, match lifecycle, and performance metrics.',
            'These tools may process visited screens, in-app interactions, and technical browser or device identifiers solely to improve gameplay, diagnose issues, and maintain service stability.',
            'Learn how Google processes data at https://policies.google.com/privacy.'
          ]
        }
      ]
    },
    {
      id: 'terms',
      shortLabel: 'Terms & EULA',
      title: 'Terms of Service & End-User License Agreement (EULA)',
      summary:
        'Competitive fair-play rules, personal software license, multiplayer conduct, and store terms for Web, Android, iOS, and PC/Steam.',
      sections: [
        {
          heading: '1. Acceptance & Scope',
          paragraphs: [
            'By registering, entering as a guest, or running LegacyX-GO on the web, Google Play, Apple App Store, or Steam, you agree to these Terms of Service and our Privacy Policy.',
            'If you access the game through third-party stores (Apple, Google, Valve/Steam), their platform terms also apply as third-party beneficiaries regarding distribution and billing.'
          ]
        },
        {
          heading: '2. Limited Software License',
          paragraphs: [
            'Daniel Sanchez grants you a personal, worldwide, free/non-exclusive, non-transferable, revocable license to play LegacyX-GO for personal entertainment or community competition.',
            'Decompiling, unauthorized commercial redistribution, or exploiting network or simulation vulnerabilities is strictly prohibited.'
          ]
        },
        {
          heading: '3. Code of Conduct & Fair Play',
          paragraphs: [
            'Automation bots, macros, binary packet tampering, impersonation, spam, DDoS attacks against hosts or signaling servers, and any illegal, discriminatory, or harassing content in chat or nicknames are strictly prohibited.',
            'We reserve the right to suspend, reset stats, or terminate accounts that violate these rules or manipulate competitive rankings.'
          ]
        },
        {
          heading: '4. Service Availability & Limitation of Liability',
          paragraphs: [
            'The service is provided "as is" and "as available." P2P room stability also depends on the network connection of the player-selected host.',
            'To the maximum extent permitted by law, the operator is not liable for indirect losses, third-party internet outages, or local network incompatibilities, without limiting mandatory consumer rights in your country.'
          ]
        },
        {
          heading: '5. Governing Law & Contact',
          paragraphs: [
            'These terms are governed by the laws of Colombia, without prejudice to mandatory consumer protection laws in your country of habitual residence.',
            'For legal inquiries or notices, contact soporte@legacyxgo.com.'
          ]
        }
      ]
    },
    {
      id: 'legal',
      shortLabel: 'Legal Notice / IP',
      title: 'Legal Notice & Intellectual Property',
      summary:
        'Operator identity, software copyright reservation, and explicit non-affiliation statement regarding third-party brands.',
      sections: [
        {
          heading: '1. Project Owner',
          paragraphs: [
            'Project / trade name: LegacyX-GO.',
            'Owner & developer: Daniel Sanchez · Country: Colombia · Official email: soporte@legacyxgo.com.'
          ]
        },
        {
          heading: '2. Non-Affiliation Statement',
          paragraphs: [
            'LegacyX-GO is an original independent 2D soccer game featuring deterministic physics and custom mechanics (Turbo, Dash, Magnus Curve, and elastic goal-net physics).',
            'This project is NOT affiliated with, sponsored by, associated with, or endorsed by Haxball, Basro, FIFA, UEFA, CONMEBOL, or any professional sports league, federation, or club.'
          ]
        },
        {
          heading: '3. Intellectual Property & Notices',
          paragraphs: [
            'The source code, networking architecture, procedural sound effects, and graphical interface are protected under applicable copyright law.',
            'If you believe any content infringes intellectual property rights, send a detailed notice to soporte@legacyxgo.com for prompt review.'
          ]
        }
      ]
    },
    {
      id: 'cookies',
      shortLabel: 'Cookies / Storage',
      title: 'Local Storage & Technical Technologies',
      summary:
        'Use of technical localStorage for sessions and controls, aggregated analytics (GA4 / Firebase Analytics), and Google advertising cookies in the Lobby.',
      sections: [
        {
          heading: '1. Strictly Necessary Storage',
          paragraphs: [
            'LegacyX-GO uses browser/WebView localStorage solely to remember essential technical preferences:',
            '• Local authentication session token when you sign in.\n• Language, audio, keybinds, mobile HUD layout, camera view, kit, and ball skin settings.\n• Record of your Terms and Privacy Policy acceptance.'
          ]
        },
        {
          heading: '2. Cookies & Advertising Technologies (Lobby)',
          paragraphs: [
            'We do not run ad trackers during active matches. On public pages and in the Lobby, Google Analytics 4 / Firebase Analytics may collect aggregated usage metrics, and Google AdSense / Google AdMob may use cookies or advertising identifiers to deliver ads and cap frequency under https://policies.google.com/privacy.',
            'You can clear this data or restrict third-party cookies anytime in your browser/device settings or at https://adssettings.google.com.'
          ]
        }
      ]
    },
    {
      id: 'rights',
      shortLabel: 'Your Rights / Deletion',
      title: 'User Rights & Account Deletion',
      summary:
        'Immediate in-app and email procedures to permanently delete your account, replays, and competitive profile.',
      sections: [
        {
          heading: '1. Immediate In-App Deletion',
          paragraphs: [
            'Any signed-in player can permanently delete their account via Settings (⚙) → Account → "Permanently delete my account".',
            'This action immediately revokes your active session and irreversibly erases your profile, leaderboard stats, cloud replays, and Auth credentials.'
          ]
        },
        {
          heading: '2. Email Requests (GDPR / CCPA / LGPD / Law 1581)',
          paragraphs: [
            'You may also request access, rectification, a data export, or manual deletion by emailing soporte@legacyxgo.com from your registered address with subject "Data / Deletion Request - LegacyX-GO".',
            'All verified requests are handled within applicable statutory deadlines (typically within 48 hours and no later than 30 calendar days).'
          ]
        }
      ]
    }
  ]
};
