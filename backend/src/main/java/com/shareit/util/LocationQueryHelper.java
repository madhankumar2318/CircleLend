package com.shareit.util;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Location normalization, legacy address parsing, and district/city alias helper.
 *
 * Uses structured database columns (pincode, state, district, town) for pan-India
 * whole-district matching without any hardcoded constituent town or PIN lists.
 */
public final class LocationQueryHelper {

    private static final Pattern EXACT_PIN_PATTERN = Pattern.compile("^\\d{6}$");
    private static final Pattern EMBEDDED_PIN_PATTERN = Pattern.compile("\\b([1-9]\\d{5})\\b");
    private static final Pattern PARENTHETICAL_PIN_PATTERN = Pattern.compile("\\(\\s*\\d{6}\\s*\\)");
    private static final Pattern PARENTHETICAL_PATTERN = Pattern.compile("\\(([^)]+)\\)");

    private static final Set<String> IGNORED_PARENTHETICALS = Set.of(
            "district",
            "whole district",
            "city",
            "pin only",
            "nct"
    );

    /**
     * True renamed/alternate names for the same Indian district or city (no constituent towns or PINs).
     */
    private static final Map<String, List<String>> CITY_RENAME_ALIASES = Map.ofEntries(
            Map.entry("tiruchirappalli", List.of("tiruchirappalli", "trichy")),
            Map.entry("trichy", List.of("tiruchirappalli", "trichy")),
            Map.entry("bengaluru", List.of("bengaluru", "bangalore")),
            Map.entry("bangalore", List.of("bengaluru", "bangalore")),
            Map.entry("mysuru", List.of("mysuru", "mysore")),
            Map.entry("mysore", List.of("mysuru", "mysore")),
            Map.entry("mangaluru", List.of("mangaluru", "mangalore")),
            Map.entry("mangalore", List.of("mangaluru", "mangalore")),
            Map.entry("shivamogga", List.of("shivamogga", "shimoga")),
            Map.entry("shimoga", List.of("shivamogga", "shimoga")),
            Map.entry("kochi", List.of("kochi", "cochin")),
            Map.entry("cochin", List.of("kochi", "cochin")),
            Map.entry("kozhikode", List.of("kozhikode", "calicut")),
            Map.entry("calicut", List.of("kozhikode", "calicut")),
            Map.entry("alappuzha", List.of("alappuzha", "alleppey")),
            Map.entry("alleppey", List.of("alappuzha", "alleppey")),
            Map.entry("vadodara", List.of("vadodara", "baroda")),
            Map.entry("baroda", List.of("vadodara", "baroda")),
            Map.entry("gurugram", List.of("gurugram", "gurgaon")),
            Map.entry("gurgaon", List.of("gurugram", "gurgaon")),
            Map.entry("thoothukudi", List.of("thoothukudi", "tuticorin")),
            Map.entry("tuticorin", List.of("thoothukudi", "tuticorin")),
            Map.entry("udhagamandalam", List.of("udhagamandalam", "ooty")),
            Map.entry("ooty", List.of("udhagamandalam", "ooty")),
            Map.entry("delhi", List.of("delhi", "new delhi")),
            Map.entry("new delhi", List.of("delhi", "new delhi")),
            Map.entry("aurangabad", List.of("aurangabad", "chhatrapati sambhajinagar")),
            Map.entry("chhatrapati sambhajinagar", List.of("aurangabad", "chhatrapati sambhajinagar")),
            Map.entry("mohali", List.of("mohali", "sas nagar")),
            Map.entry("sas nagar", List.of("mohali", "sas nagar")),
            Map.entry("cherrapunji", List.of("cherrapunji", "sohra")),
            Map.entry("sohra", List.of("cherrapunji", "sohra")),
            Map.entry("prayagraj", List.of("prayagraj", "allahabad")),
            Map.entry("allahabad", List.of("prayagraj", "allahabad")),
            Map.entry("ayodhya", List.of("ayodhya", "faizabad")),
            Map.entry("faizabad", List.of("ayodhya", "faizabad"))
    );

    public record ParsedLocation(String town, String district, String state, String pincode) {}

    private LocationQueryHelper() {
    }

    public static boolean isExactPincode(String location) {
        if (location == null) {
            return false;
        }
        return EXACT_PIN_PATTERN.matcher(location.trim()).matches();
    }

    public static String normalizePincode(String pincode) {
        if (pincode == null) {
            return null;
        }
        String digits = pincode.replaceAll("\\D", "");
        if (digits.length() == 6 && digits.charAt(0) != '0') {
            return digits;
        }
        return null;
    }

    public static String normalizePart(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim().replaceAll("\\s+", " ");
        return trimmed.isEmpty() ? null : trimmed;
    }

    /**
     * Strips parenthetical labels (e.g. "Tiruchirappalli (District)" -> "Tiruchirappalli",
     * "Bengaluru (Bangalore)" -> "Bengaluru") and trailing "District" suffix for clean storage.
     */
    public static String normalizeDistrict(String district) {
        String clean = normalizePart(district);
        if (clean == null) {
            return null;
        }
        clean = PARENTHETICAL_PATTERN.matcher(clean).replaceAll(" ")
                .replaceAll("\\s+", " ")
                .replaceAll("(?i)\\s+district$", "")
                .trim();
        return clean.isEmpty() ? null : clean;
    }

    /**
     * Best-effort parser for legacy comma-separated Indian location strings such as:
     * - "Musiri, Tiruchirappalli, Tamil Nadu, (621211)"
     * - "45/2, Salem main road, Old bus stand sar, Musiri, Tiruchirappalli, Tamil Nadu, (621211)"
     */
    public static ParsedLocation parseLegacyLocation(String location) {
        String clean = normalizePart(location);
        if (clean == null || clean.equalsIgnoreCase("Local Community")) {
            return new ParsedLocation(null, null, null, null);
        }

        String pincode = null;
        Matcher pinMatcher = EMBEDDED_PIN_PATTERN.matcher(clean);
        while (pinMatcher.find()) {
            pincode = pinMatcher.group(1);
        }

        String withoutPin = PARENTHETICAL_PIN_PATTERN.matcher(clean).replaceAll("");
        if (pincode != null) {
            withoutPin = withoutPin.replaceAll("[,\\s]+" + Pattern.quote(pincode) + "\\s*$", "");
        }

        List<String> parts = new ArrayList<>();
        for (String rawPart : withoutPin.split(",")) {
            String part = normalizePart(rawPart);
            if (part != null) {
                parts.add(part);
            }
        }

        String state = null;
        String district = null;
        String town = null;

        int n = parts.size();
        if (n >= 3) {
            state = parts.get(n - 1);
            district = normalizeDistrict(parts.get(n - 2));
            town = parts.get(n - 3);
        } else if (n == 2) {
            state = parts.get(1);
            district = normalizeDistrict(parts.get(0));
        }

        return new ParsedLocation(
                truncate(town, 120),
                truncate(district, 120),
                truncate(state, 120),
                pincode
        );
    }

    /**
     * Returns lowercased terms for a location query.
     * - Exact 6-digit PINs stay strictly single-term.
     * - Districts/cities expand ONLY to official/common renamed aliases (never constituent towns).
     */
    public static List<String> expandSearchTerms(String location) {
        if (location == null) {
            return Collections.emptyList();
        }
        String trimmed = location.trim().toLowerCase();
        if (trimmed.isEmpty() || trimmed.equals("all") || trimmed.equals("all india")) {
            return Collections.emptyList();
        }

        if (EXACT_PIN_PATTERN.matcher(trimmed).matches()) {
            return List.of(trimmed);
        }

        Set<String> seedTerms = new LinkedHashSet<>();

        Matcher parenMatcher = PARENTHETICAL_PATTERN.matcher(trimmed);
        while (parenMatcher.find()) {
            String inner = parenMatcher.group(1).trim();
            if (!inner.isEmpty() && !IGNORED_PARENTHETICALS.contains(inner)) {
                seedTerms.add(inner);
            }
        }

        String base = PARENTHETICAL_PATTERN.matcher(trimmed).replaceAll(" ")
                .replaceAll("\\s+", " ")
                .trim();
        base = base.replaceAll("\\s+district$", "").trim();
        if (!base.isEmpty()) {
            seedTerms.add(base);
        }

        if (seedTerms.isEmpty()) {
            seedTerms.add(trimmed);
        }

        Set<String> expanded = new LinkedHashSet<>();
        for (String term : seedTerms) {
            expanded.add(term);
            List<String> aliases = CITY_RENAME_ALIASES.get(term);
            if (aliases != null) {
                expanded.addAll(aliases);
            }
        }

        return new ArrayList<>(expanded);
    }

    private static String truncate(String value, int maxLen) {
        if (value == null) {
            return null;
        }
        return value.length() > maxLen ? value.substring(0, maxLen) : value;
    }
}
