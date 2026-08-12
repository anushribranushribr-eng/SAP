/**
 * DeepInfant V2 - Dataset Filename Tag Parser
 * Decodes iOS (.caf) and Android (.3gp) baby cry filename conventions
 */

class FilenameDecoder {
    constructor() {
        this.genderMap = {
            'm': 'Male (m)',
            'f': 'Female (f)'
        };

        this.ageMap = {
            '04': '0 to 4 weeks old (Infant)',
            '48': '4 to 8 weeks old (Neonate)',
            '26': '2 to 6 months old (Baby)',
            '72': '7 months to 2 years old (Toddler)',
            '22': 'More than 2 years old'
        };

        this.reasonMap = {
            'hu': { name: 'Hungry (hu)', classId: 'hungry', icon: 'fa-utensils' },
            'bu': { name: 'Needs Burping (bu)', classId: 'burping', icon: 'fa-wind' },
            'bp': { name: 'Belly Pain / Colic (bp)', classId: 'belly_pain', icon: 'fa-bolt' },
            'dc': { name: 'General Discomfort (dc)', classId: 'discomfort', icon: 'fa-toilet-paper' },
            'sc': { name: 'Discomfort / Startled (sc)', classId: 'discomfort', icon: 'fa-ghost' },
            'ti': { name: 'Tired / Sleepy (ti)', classId: 'tired', icon: 'fa-bed' }
        };
    }

    parse(filenameString) {
        if (!filenameString) return null;

        const cleanStr = filenameString.trim();

        // 1. Determine OS Format by extension
        let os = 'Unknown Format';
        let ext = '';
        if (cleanStr.toLowerCase().endsWith('.caf')) {
            os = 'Apple iOS (.caf)';
            ext = 'caf';
        } else if (cleanStr.toLowerCase().endsWith('.3gp')) {
            os = 'Android (.3gp)';
            ext = '3gp';
        } else if (cleanStr.includes('.wav') || cleanStr.includes('.mp3')) {
            os = 'Generic Audio File';
        }

        // Standard hyphen-split tokenization
        // Format: [UUID-36-chars]-[TIMESTAMP]-[VERSION]-[GENDER]-[AGE]-[REASON].[EXT]
        // e.g. 0D1AD73E-4C5E-45F3-85C4-9A3CB71E8856-1430742197-1.0-m-04-hu.caf
        // Tokenizing by hyphen when UUID has 4 hyphens inside
        const uuidRegex = /([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})-(.+)/;
        const match = cleanStr.match(uuidRegex);

        if (!match) {
            return {
                valid: false,
                os: os,
                raw: cleanStr,
                error: 'Filename does not match standard DeepInfant UUID pattern.'
            };
        }

        const uuid = match[1];
        const remainder = match[2]; // e.g. "1430742197-1.0-m-04-hu.caf"
        const parts = remainder.split('-');

        let timestampRaw = parts[0] || 'Unknown';
        let version = parts[1] || '1.0';
        let genderCode = (parts[2] || '').toLowerCase();
        let ageCode = parts[3] || '';
        
        let reasonWithExt = parts[4] || '';
        let reasonCode = reasonWithExt.split('.')[0].toLowerCase();

        // Format Timestamp
        let dateObj = null;
        let formattedDate = 'Invalid Timestamp';
        const tsNum = parseInt(timestampRaw, 10);
        if (!isNaN(tsNum)) {
            // Android uses milliseconds (13 digits), iOS uses seconds (10 digits)
            dateObj = tsNum > 10000000000 ? new Date(tsNum) : new Date(tsNum * 1000);
            formattedDate = dateObj.toUTCString() + ` (${dateObj.toLocaleString()})`;
        }

        const genderLabel = this.genderMap[genderCode] || `Unknown (${genderCode})`;
        const ageLabel = this.ageMap[ageCode] || `Age Category (${ageCode})`;
        const reasonObj = this.reasonMap[reasonCode] || { name: `Unclassified (${reasonCode})`, classId: 'unknown', icon: 'fa-question' };

        return {
            valid: true,
            os: os,
            uuid: uuid,
            timestampRaw: timestampRaw,
            formattedDate: formattedDate,
            appVersion: version,
            gender: genderLabel,
            ageCategory: ageLabel,
            reasonTag: reasonObj.name,
            classId: reasonObj.classId,
            reasonIcon: reasonObj.icon
        };
    }
}
