class DoHFetcher {
    constructor() {
        this.dohServers = [];
        this.currentFormat = 'plain';
        this.customUrls = [];
        this.init();
    }

    init() {
        this.bindEvents();
    }

    bindEvents() {
        const fetchBtn = document.getElementById('fetchBtn');
        const formatTabs = document.querySelectorAll('.format-tab');
        const downloadBtns = document.querySelectorAll('.download-btn');
        const addCustomUrlBtn = document.getElementById('addCustomUrlBtn');
        const customUrlInput = document.getElementById('customUrlInput');

        fetchBtn.addEventListener('click', () => this.fetchAll());
        
        formatTabs.forEach(tab => {
            tab.addEventListener('click', (e) => {
                formatTabs.forEach(t => t.classList.remove('active'));
                e.target.classList.add('active');
                this.currentFormat = e.target.dataset.format;
                this.updatePreview();
            });
        });

        downloadBtns.forEach(btn => {
            btn.addEventListener('click', (e) => {
                const format = e.currentTarget.dataset.format;
                this.download(format);
            });
        });

        addCustomUrlBtn.addEventListener('click', () => this.addCustomUrl());
        customUrlInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') this.addCustomUrl();
        });
    }

    addCustomUrl() {
        const input = document.getElementById('customUrlInput');
        const url = input.value.trim();
        
        if (!url) return;
        
        let normalizedUrl = url;
        if (!url.startsWith('http://') && !url.startsWith('https://')) {
            normalizedUrl = 'https://' + url;
        }

        if (this.customUrls.includes(normalizedUrl)) {
            input.value = '';
            return;
        }

        this.customUrls.push(normalizedUrl);
        this.renderCustomUrlList();
        input.value = '';
    }

    removeCustomUrl(url) {
        this.customUrls = this.customUrls.filter(u => u !== url);
        this.renderCustomUrlList();
    }

    renderCustomUrlList() {
        const list = document.getElementById('customUrlList');
        list.innerHTML = '';

        this.customUrls.forEach(url => {
            const item = document.createElement('div');
            item.className = 'custom-url-item';
            item.innerHTML = `
                <span class="custom-url-text">${url}</span>
                <button class="remove-btn" data-url="${url}">移除</button>
            `;
            item.querySelector('.remove-btn').addEventListener('click', () => this.removeCustomUrl(url));
            list.appendChild(item);
        });
    }

    async fetchAll() {
        const btn = document.getElementById('fetchBtn');
        const btnText = btn.querySelector('.btn-text');
        const btnLoading = btn.querySelector('.btn-loading');

        btn.disabled = true;
        btnText.style.display = 'none';
        btnLoading.style.display = 'inline';

        this.dohServers = [];

        try {
            const fetchTasks = [];
            const sourceCurlWiki = document.getElementById('sourceCurlWiki').checked;
            const sourceDoHNet = document.getElementById('sourceDoHNet').checked;

            if (sourceCurlWiki) {
                fetchTasks.push(this.fetchFromCurlWiki());
            }

            if (sourceDoHNet) {
                fetchTasks.push(this.fetchFromDoHNet());
            }

            for (const customUrl of this.customUrls) {
                fetchTasks.push(this.fetchFromCustomUrl(customUrl));
            }

            const results = await Promise.allSettled(fetchTasks);

            const allServers = [];
            results.forEach(result => {
                if (result.status === 'fulfilled' && result.value) {
                    allServers.push(...result.value);
                }
            });

            this.dohServers = this.deduplicate(allServers);
            this.showResults();
        } catch (error) {
            console.error('Fetch error:', error);
            alert('获取数据时出现错误，请稍后重试');
        } finally {
            btn.disabled = false;
            btnText.style.display = 'inline';
            btnLoading.style.display = 'none';
        }
    }

    async fetchWithProxy(url) {
        const proxies = [
            (u) => `/api/fetch?url=${encodeURIComponent(u)}`,
            (u) => `https://api.allorigins.win/raw?url=${encodeURIComponent(u)}`,
            (u) => `https://corsproxy.io/?${encodeURIComponent(u)}`
        ];

        for (const proxy of proxies) {
            try {
                const response = await fetch(proxy(url));
                if (response.ok) {
                    return await response.text();
                }
            } catch (e) {
                continue;
            }
        }
        throw new Error('All proxies failed');
    }

    async fetchFromCurlWiki() {
        const sourceUrl = 'https://github.com/curl/curl/wiki/DNS-over-HTTPS';
        try {
            const response = await fetch('/api/curl-wiki');
            if (response.ok) {
                const data = await response.json();
                return (data.servers || []).map(s => ({...s, source: sourceUrl}));
            }
        } catch (error) {
            console.log('API not available, trying direct fetch...');
        }

        try {
            const text = await this.fetchWithProxy('https://raw.githubusercontent.com/wiki/curl/curl/DNS-over-HTTPS.md');
            return this.parseCurlWiki(text, sourceUrl);
        } catch (error) {
            console.error('Curl wiki fetch error:', error);
            return [];
        }
    }

    async fetchFromDoHNet() {
        const sourceUrl = 'https://doh.cmliussss.net';
        try {
            const response = await fetch('/api/doh-net');
            if (response.ok) {
                const data = await response.json();
                return (data.servers || []).map(s => ({...s, source: sourceUrl}));
            }
        } catch (error) {
            console.log('API not available, trying direct fetch...');
        }

        try {
            const text = await this.fetchWithProxy(sourceUrl);
            return this.parseDoHNet(text, sourceUrl);
        } catch (error) {
            console.error('DoH net fetch error:', error);
            return [];
        }
    }

    async fetchFromCustomUrl(url) {
        try {
            const text = await this.fetchWithProxy(url);
            return this.parseGeneric(text, url);
        } catch (error) {
            console.error('Custom URL fetch error:', error);
            return [];
        }
    }

    parseCurlWiki(markdown, sourceUrl) {
        const servers = [];
        const urlPattern = /https?:\/\/[^\s\)\]\|<>"']+/gi;
        const lines = markdown.split('\n');

        for (const line of lines) {
            const lowerLine = line.toLowerCase();
            if (lowerLine.includes('dns') || lowerLine.includes('doh') || lowerLine.includes('provider')) {
                const matches = line.match(urlPattern);
                if (matches) {
                    for (let url of matches) {
                        url = url.replace(/[.,;:!?\)\]\}]+$/, '');
                        if (this.isValidDoHUrl(url)) {
                            const name = this.extractName(line, url);
                            servers.push({
                                url,
                                name,
                                source: sourceUrl
                            });
                        }
                    }
                }
            }
        }

        return servers;
    }

    parseDoHNet(html, sourceUrl) {
        const servers = [];
        const urlPattern = /https?:\/\/[^\s"'<>]+/gi;
        const matches = html.match(urlPattern);

        if (matches) {
            const seen = new Set();
            for (let url of matches) {
                url = url.replace(/[.,;:!?\)\]\}]+$/, '');
                if (this.isValidDoHUrl(url) && !seen.has(url.toLowerCase())) {
                    seen.add(url.toLowerCase());
                    const name = this.extractNameFromUrl(url);
                    servers.push({
                        url,
                        name,
                        source: sourceUrl
                    });
                }
            }
        }

        return servers;
    }

    parseGeneric(content, sourceUrl) {
        const servers = [];
        const urlPattern = /https?:\/\/[^\s"'<>]+/gi;
        const matches = content.match(urlPattern);

        if (matches) {
            const seen = new Set();
            for (let url of matches) {
                url = url.replace(/[.,;:!?\)\]\}]+$/, '');
                if (this.isValidDoHUrl(url) && !seen.has(url.toLowerCase())) {
                    seen.add(url.toLowerCase());
                    const name = this.extractNameFromUrl(url);
                    servers.push({
                        url,
                        name,
                        source: sourceUrl
                    });
                }
            }
        }

        return servers;
    }

    isValidDoHUrl(url) {
        if (!url.startsWith('https://')) return false;
        const urlLower = url.toLowerCase();
        const excludeKeywords = ['.js', '.css', '.png', '.jpg', '.svg', '.woff', '.ico', '.gif', 'google.com', 'facebook.com', 'twitter.com', 'github.com', 'jquery', 'bootstrap', 'cdn'];
        if (excludeKeywords.some(kw => urlLower.includes(kw))) return false;
        const dohKeywords = ['dns', 'doh', 'resolve'];
        return dohKeywords.some(kw => urlLower.includes(kw));
    }

    extractName(line, url) {
        const patterns = [
            /^\s*[\*\-\|]\s*\[([^\]]+)\]/,
            /^\s*[\*\-\|]\s*\*\*([^*]+)\*\*/,
            /^\s*[\*\-\|]\s*([^\-\|\[\]]+?)\s*[–\-:\|]/
        ];

        for (const pattern of patterns) {
            const match = line.match(pattern);
            if (match && match[1]) {
                let name = match[1].trim();
                name = name.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
                name = name.replace(/[#*_`]/g, '').trim();
                if (name.length > 1 && name.length < 50 && !name.includes('http') && !name.match(/^[\d\s]+$/)) {
                    return name;
                }
            }
        }

        return this.extractNameFromUrl(url);
    }

    extractNameFromUrl(url) {
        try {
            const urlObj = new URL(url);
            const hostname = urlObj.hostname;
            
            const knownProviders = {
                'cloudflare-dns.com': 'Cloudflare',
                'dns.google': 'Google',
                'dns.quad9.net': 'Quad9',
                'doh.opendns.com': 'OpenDNS',
                'dns.adguard.com': 'AdGuard',
                'doh.cleanbrowsing.org': 'CleanBrowsing',
                'dns.nextdns.io': 'NextDNS',
                'doh.mullvad.net': 'Mullvad',
                'dns.controld.com': 'ControlD',
                'doh.tiar.app': 'Tiarap',
                'doh.dnswarden.com': 'DNSWarden',
                'dnsforge.de': 'DNSForge',
                'doh.applied-privacy.net': 'AppliedPrivacy',
                'dns.digitale-gesellschaft.ch': 'DigitaleGesellschaft',
                'doh.li': 'doh.li',
                'dns.cmli.us': 'Cmliuss'
            };

            for (const [domain, name] of Object.entries(knownProviders)) {
                if (hostname.includes(domain) || domain.includes(hostname)) {
                    return name;
                }
            }

            let parts = hostname.split('.');
            let name = '';
            
            if (parts.length >= 2) {
                const tlds = ['com', 'net', 'org', 'io', 'app', 'dev', 'de', 'ch', 'uk', 'jp', 'cn', 'us'];
                const mainPart = parts[parts.length - 2];
                
                if (tlds.includes(parts[parts.length - 1]) && parts.length >= 3) {
                    name = parts[parts.length - 3];
                } else {
                    name = mainPart;
                }
            } else {
                name = parts[0];
            }

            name = name
                .replace(/^(dns|doh|doht?|resolver?|secure|api|www)-?/i, '')
                .replace(/-(dns|doh|doht?|resolver?|secure|api)$/i, '')
                .replace(/-/g, ' ')
                .trim();

            if (name.length < 2) {
                name = parts[parts.length - 2] || parts[0];
            }

            return name.charAt(0).toUpperCase() + name.slice(1).toLowerCase();
        } catch {
            return '';
        }
    }

    deduplicate(servers) {
        const seen = new Set();
        return servers.filter(server => {
            const normalized = this.normalizeUrl(server.url);
            if (seen.has(normalized)) {
                return false;
            }
            seen.add(normalized);
            return true;
        });
    }

    normalizeUrl(url) {
        try {
            let normalized = url.toLowerCase().trim();
            normalized = normalized.replace(/\/+$/, '');
            normalized = normalized.replace(/^https?:\/\//, 'https://');
            if (!normalized.startsWith('https://')) {
                normalized = 'https://' + normalized;
            }
            return normalized;
        } catch {
            return url.toLowerCase().trim();
        }
    }

    showResults() {
        const statsSection = document.getElementById('statsSection');
        const previewSection = document.getElementById('previewSection');
        const downloadSection = document.getElementById('downloadSection');

        document.getElementById('totalCount').textContent = this.dohServers.length + ' 条';
        document.getElementById('uniqueCount').textContent = this.dohServers.length;

        statsSection.style.display = 'block';
        statsSection.classList.add('fade-in');

        previewSection.style.display = 'block';
        previewSection.classList.add('fade-in');

        downloadSection.style.display = 'block';
        downloadSection.classList.add('fade-in');

        this.updatePreview();
    }

    updatePreview() {
        const previewContent = document.getElementById('previewContent');
        const content = this.formatContent(this.currentFormat);
        previewContent.textContent = content;
    }

    formatContent(format) {
        switch (format) {
            case 'plain':
                return this.toPlain();
            case 'json':
                return this.toJSON();
            case 'yaml':
                return this.toYAML();
            default:
                return this.toPlain();
        }
    }

    toPlain() {
        return this.dohServers.map(s => s.url).join('\n');
    }

    toJSON() {
        const obj = {
            generated_at: new Date().toISOString(),
            total: this.dohServers.length,
            servers: this.dohServers.map(s => ({
                url: s.url,
                name: s.name || '',
                source: s.source || ''
            }))
        };
        return JSON.stringify(obj, null, 2);
    }

    toYAML() {
        let yaml = `generated_at: "${new Date().toISOString()}"\ntotal: ${this.dohServers.length}\nservers:\n`;
        this.dohServers.forEach(s => {
            yaml += `  - url: "${s.url}"\n`;
            if (s.name) yaml += `    name: "${s.name}"\n`;
            if (s.source) yaml += `    source: "${s.source}"\n`;
        });
        return yaml;
    }

    toCSV() {
        let csv = 'URL,Name,Source\n';
        this.dohServers.forEach(s => {
            const name = (s.name || '').replace(/"/g, '""');
            const source = (s.source || '').replace(/"/g, '""');
            csv += `"${s.url}","${name}","${source}"\n`;
        });
        return csv;
    }

    download(format) {
        let content, filename, mimeType;

        switch (format) {
            case 'txt':
                content = this.toPlain();
                filename = 'doh-servers.txt';
                mimeType = 'text/plain';
                break;
            case 'json':
                content = this.toJSON();
                filename = 'doh-servers.json';
                mimeType = 'application/json';
                break;
            case 'yaml':
                content = this.toYAML();
                filename = 'doh-servers.yaml';
                mimeType = 'text/yaml';
                break;
            case 'csv':
                content = this.toCSV();
                filename = 'doh-servers.csv';
                mimeType = 'text/csv';
                break;
            default:
                return;
        }

        const blob = new Blob([content], { type: mimeType + ';charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }
}

document.addEventListener('DOMContentLoaded', () => {
    new DoHFetcher();
});
