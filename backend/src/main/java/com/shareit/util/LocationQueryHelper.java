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
 * Expands district/city search filters into verified aliases, constituent towns,
 * and verified PIN codes, while keeping exact 6-digit PIN searches strict.
 */
public final class LocationQueryHelper {

    private static final Pattern EXACT_PIN_PATTERN = Pattern.compile("^\\d{6}$");
    private static final Pattern PARENTHETICAL_PATTERN = Pattern.compile("\\(([^)]+)\\)");

    private static final Set<String> IGNORED_PARENTHETICALS = Set.of(
            "district",
            "whole district",
            "city",
            "pin only",
            "nct"
    );

    /**
     * Verified district/city expansions using exact town names and verified 6-digit PINs only
     * (never broad 3-digit PIN prefixes like "621" which overlap neighboring districts such as
     * Perambalur and Ariyalur).
     */
    private static final Map<String, List<String>> DISTRICT_AND_CITY_ALIASES = Map.ofEntries(
            Map.entry("tiruchirappalli", List.of(
                    "tiruchirappalli", "trichy",
                    "musiri", "srirangam", "lalgudi", "thuraiyur", "turaiyur",
                    "manapparai", "tiruverumbur", "thottiyam", "manachanallur",
                    "620001", "620006", "621211", "621010", "621601", "621306"
            )),
            Map.entry("trichy", List.of(
                    "tiruchirappalli", "trichy",
                    "musiri", "srirangam", "lalgudi", "thuraiyur", "turaiyur",
                    "manapparai", "tiruverumbur", "thottiyam", "manachanallur",
                    "620001", "620006", "621211", "621010", "621601", "621306"
            )),
            Map.entry("karur", List.of(
                    "karur", "kulithalai", "kulittalai", "639001", "639104"
            )),
            Map.entry("bengaluru", List.of("bengaluru", "bangalore")),
            Map.entry("bangalore", List.of("bengaluru", "bangalore")),
            Map.entry("mysuru", List.of("mysuru", "mysore")),
            Map.entry("mysore", List.of("mysuru", "mysore")),
            Map.entry("mangaluru", List.of("mangaluru", "mangalore")),
            Map.entry("mangalore", List.of("mangaluru", "mangalore")),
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
            Map.entry("sohra", List.of("cherrapunji", "sohra"))
    );

    private LocationQueryHelper() {
    }

    /**
     * Returns lowercased SQL LIKE terms for a location query.
     * Exact 6-digit PINs stay strict (single term) so city PIN 620001 never matches 621211.
     */
    public static List<String> expandSearchTerms(String location) {
        if (location == null) {
            return Collections.emptyList();
        }
        String trimmed = location.trim().toLowerCase();
        if (trimmed.isEmpty() || trimmed.equals("all") || trimmed.equals("all india")) {
            return Collections.emptyList();
        }

        // Exact 6-digit PIN code searches remain strictly pinned to that PIN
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
            List<String> aliases = DISTRICT_AND_CITY_ALIASES.get(term);
            if (aliases != null) {
                expanded.addAll(aliases);
            }
        }

        return new ArrayList<>(expanded);
    }
}
