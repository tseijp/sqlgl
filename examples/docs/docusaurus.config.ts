import { themes as prismThemes } from 'prism-react-renderer'
import type { Config } from '@docusaurus/types'
import type * as Preset from '@docusaurus/preset-classic'

// This runs in Node.js - Don't use client-side code here (browser APIs, JSX...)

const config: Config = {
        title: 'sqlgl',
        tagline: 'sql for webgl / webgpu',
        favicon: 'img/favicon.ico',

        // Future flags, see https://docusaurus.io/docs/api/docusaurus-config#future
        future: {
                v4: true, // Improve compatibility with the upcoming Docusaurus v4
        },

        // Set the production url of your site here
        url: 'https://sqlgl.tsei.jp',
        // Set the /<baseUrl>/ pathname under which your site is served
        // For GitHub pages deployment, it is often '/<projectName>/'
        baseUrl: '/',

        // GitHub pages deployment config.
        // If you aren't using GitHub pages, you don't need these.
        organizationName: 'tseijp', // Usually your GitHub org/user name.
        projectName: 'sqlgl', // Usually your repo name.

        onBrokenLinks: 'warn',

        // Even if you don't use internationalization, you can use this field to set
        // useful metadata like html lang. For example, if your site is Chinese, you
        // may want to replace "en" with "zh-Hans".
        i18n: {
                defaultLocale: 'en',
                locales: ['en'],
        },

        presets: [
                [
                        'classic',
                        {
                                docs: {
                                        sidebarPath: './sidebars.ts',
                                        // Please change this to your repo.
                                        // Remove this to remove the "edit this page" links.
                                        editUrl: 'https://github.com/tseijp/sqlgl/tree/main/examples/docs/docs',
                                },
                        } satisfies Preset.Options,
                ],
        ],
        plugins: [
                [
                        '@docusaurus/plugin-content-docs',
                        {
                                id: 'examples',
                                path: 'examples/',
                                routeBasePath: 'examples',
                                editUrl: 'https://github.com/tseijp/sqlgl/tree/main/examples/docs/examples',
                        },
                ],
        ],
        themes: ['@docusaurus/theme-live-codeblock'],

        themeConfig: {
                // Replace with your project's social card
                image: 'img/docusaurus-social-card.jpg',
                colorMode: {
                        respectPrefersColorScheme: true,
                },
                navbar: {
                        title: 'SQLGL',
                        logo: {
                                alt: ' ',
                                src: 'img/logo.svg',
                        },
                        items: [
                                {
                                        type: 'docSidebar',
                                        sidebarId: 'tutorialSidebar',
                                        position: 'left',
                                        label: 'Docs',
                                },
                                { to: '/examples', label: 'Examples', position: 'left' },
                                {
                                        href: 'https://github.com/facebook/docusaurus',
                                        label: 'GitHub',
                                        position: 'right',
                                },
                        ],
                },
                footer: {
                        style: 'dark',
                        links: [
                                {
                                        title: 'Docs',
                                        items: [
                                                {
                                                        label: 'Tutorial',
                                                        to: '/docs/intro',
                                                },
                                        ],
                                },
                                {
                                        title: 'Community',
                                        items: [
                                                {
                                                        label: 'Stack Overflow',
                                                        href: 'https://stackoverflow.com/questions/tagged/sqlgl',
                                                },
                                                {
                                                        label: 'Discord',
                                                        href: 'https://discordapp.com/invite/sqlgl',
                                                },
                                                {
                                                        label: 'X',
                                                        href: 'https://x.com/sqlgl',
                                                },
                                        ],
                                },
                                {
                                        title: 'More',
                                        items: [
                                                {
                                                        label: 'Blog',
                                                        to: '/blog',
                                                },
                                                {
                                                        label: 'GitHub',
                                                        href: 'https://github.com/tseijp/sqlgl',
                                                },
                                        ],
                                },
                        ],
                        copyright: `Copyright © ${new Date().getFullYear()} My Project, Inc. Built with Docusaurus.`,
                },
                prism: {
                        theme: prismThemes.github,
                        darkTheme: prismThemes.dracula,
                },
        } satisfies Preset.ThemeConfig,
}

export default config
