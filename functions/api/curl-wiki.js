export async function onRequest(context) {
    if (context.request.method === 'OPTIONS') {
        return new Response(null, {
            status: 200,
            headers: {
                'Access-Control-Allow-Origin': '*',
                'Access-Control-Allow-Methods': 'GET, OPTIONS',
                'Access-Control-Allow-Headers': 'Content-Type'
            }
        });
    }

    const sourceUrl = 'https://github.com/curl/curl/wiki/DNS-over-HTTPS';

    try {
        const response = await fetch('https://raw.githubusercontent.com/wiki/curl/curl/DNS-over-HTTPS.md');
        const text = await response.text();
        const servers = parseCurlWiki(text, sourceUrl);
        
        return new Response(JSON.stringify({ servers, source: sourceUrl }), {
            status: 200,
            headers: {
                'Content-Type': 'application/json',
                'Access-Control-Allow-Origin': '*'
            }
        });
    } catch (error) {
        return new Response(JSON.stringify({ error: 'Failed to fetch data', servers: [] }), {
            status: 500,
            headers: {
                'Content-Type': 'application/json',
                'Access-Control-Allow-Origin': '*'
            }
        });
    }
}

function parseCurlWiki(markdown, sourceUrl) {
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
                    if (isValidDoHUrl(url)) {
                        const name = extractName(line, url);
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

function isValidDoHUrl(url) {
    if (!url.startsWith('https://')) return false;
    const urlLower = url.toLowerCase();
    const excludeKeywords = ['.js', '.css', '.png', '.jpg', '.svg', '.woff', '.ico', '.gif', 'google.com', 'facebook.com', 'twitter.com', 'github.com', 'jquery', 'bootstrap', 'cdn'];
    if (excludeKeywords.some(kw => urlLower.includes(kw))) return false;
    const dohKeywords = ['dns', 'doh', 'resolve'];
    return dohKeywords.some(kw => urlLower.includes(kw));
}

function extractName(line, url) {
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

    return extractNameFromUrl(url);
}

function extractNameFromUrl(url) {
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
            
            if (tlds.includes(parts[parts.length - 1]) && parts.length >= 3) {
                name = parts[parts.length - 3];
            } else {
                name = parts[parts.length - 2];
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
