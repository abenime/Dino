use parking_lot::RwLock;
use serde::{Deserialize, Serialize};
use std::{collections::HashSet, sync::Arc};
use url::Url;

const MAX_POLICY_ENTRIES: usize = 256;
const MAX_DOMAIN_LENGTH: usize = 253;
const MAX_RATIONALE_LENGTH: usize = 160;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TrackerEntry {
    pub domain: String,
    pub category: String,
    pub include_subdomains: bool,
    pub rationale: String,
}

#[derive(Debug, Clone)]
struct TrackerRule {
    domain: String,
    include_subdomains: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum MatchDecision {
    Allow,
    Block,
    Invalid,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MatchOutcome {
    pub decision: MatchDecision,
    pub normalized_host: Option<String>,
    pub matched_domain: Option<String>,
}

impl MatchOutcome {
    pub fn is_blocked(&self) -> bool {
        self.decision != MatchDecision::Allow
    }
}

#[derive(Debug, Default)]
struct RuleSet {
    enabled: bool,
    rules: Vec<TrackerRule>,
}

#[derive(Debug, Clone, Default)]
pub struct BlockingEngine {
    inner: Arc<RwLock<RuleSet>>,
}

impl BlockingEngine {
    pub fn configure(&self, enabled: bool, entries: Vec<TrackerEntry>) -> Result<(), String> {
        if entries.is_empty() || entries.len() > MAX_POLICY_ENTRIES {
            return Err("tracker policy entry count is outside supported bounds".into());
        }

        let mut rules = Vec::with_capacity(entries.len());
        let mut seen = HashSet::with_capacity(entries.len());
        let mut previous: Option<String> = None;
        for entry in entries {
            validate_entry(&entry)?;
            if !seen.insert(entry.domain.clone()) {
                return Err("tracker policy contains duplicate domains".into());
            }
            if previous
                .as_ref()
                .is_some_and(|domain| domain >= &entry.domain)
            {
                return Err("tracker policy domains must be strictly sorted".into());
            }
            previous = Some(entry.domain.clone());
            rules.push(TrackerRule {
                domain: entry.domain,
                include_subdomains: entry.include_subdomains,
            });
        }

        *self.inner.write() = RuleSet { enabled, rules };
        Ok(())
    }

    pub fn classify(&self, raw_url: &str) -> MatchOutcome {
        if raw_url.len() > 4096
            || raw_url
                .chars()
                .any(|character| character.is_ascii_control() || character == ' ')
        {
            return invalid_outcome();
        }
        match Url::parse(raw_url) {
            Ok(url) => self.check(&url),
            Err(_) => invalid_outcome(),
        }
    }

    pub fn check(&self, url: &Url) -> MatchOutcome {
        let Some(normalized_host) = normalize_network_host(url) else {
            return invalid_outcome();
        };
        let set = self.inner.read();
        if !set.enabled {
            return allow_outcome(normalized_host);
        }

        if let Some(rule) = set.rules.iter().find(|rule| {
            normalized_host == rule.domain
                || (rule.include_subdomains
                    && normalized_host.ends_with(&format!(".{}", rule.domain)))
        }) {
            return MatchOutcome {
                decision: MatchDecision::Block,
                normalized_host: Some(normalized_host),
                matched_domain: Some(rule.domain.clone()),
            };
        }
        allow_outcome(normalized_host)
    }
}

fn validate_entry(entry: &TrackerEntry) -> Result<(), String> {
    if !valid_domain(&entry.domain) {
        return Err("tracker policy contains an invalid canonical domain".into());
    }
    if !matches!(
        entry.category.as_str(),
        "advertising" | "analytics" | "content-recommendation" | "measurement" | "session-replay"
    ) {
        return Err("tracker policy contains an unsupported category".into());
    }
    let rationale_length = entry.rationale.chars().count();
    if !(12..=MAX_RATIONALE_LENGTH).contains(&rationale_length) {
        return Err("tracker policy rationale is outside supported bounds".into());
    }
    Ok(())
}

fn valid_domain(domain: &str) -> bool {
    if domain.is_empty()
        || domain.len() > MAX_DOMAIN_LENGTH
        || domain != domain.to_ascii_lowercase()
        || domain.ends_with('.')
    {
        return false;
    }
    let labels: Vec<&str> = domain.split('.').collect();
    if labels.len() < 2 {
        return false;
    }
    if labels.iter().any(|label| {
        label.is_empty()
            || label.len() > 63
            || label.starts_with('-')
            || label.ends_with('-')
            || !label.chars().all(|character| {
                character.is_ascii_lowercase() || character.is_ascii_digit() || character == '-'
            })
    }) {
        return false;
    }
    let suffix = labels.last().expect("domain has at least two labels");
    (2..=63).contains(&suffix.len())
        && suffix
            .chars()
            .all(|character| character.is_ascii_lowercase())
}

fn normalize_network_host(url: &Url) -> Option<String> {
    if !matches!(url.scheme(), "http" | "https") {
        return None;
    }
    let host = url.host_str()?.to_ascii_lowercase();
    let normalized = host.strip_suffix('.').unwrap_or(&host).to_owned();
    if normalized.is_empty() || normalized.len() > MAX_DOMAIN_LENGTH {
        None
    } else {
        Some(normalized)
    }
}

fn invalid_outcome() -> MatchOutcome {
    MatchOutcome {
        decision: MatchDecision::Invalid,
        normalized_host: None,
        matched_domain: None,
    }
}

fn allow_outcome(normalized_host: String) -> MatchOutcome {
    MatchOutcome {
        decision: MatchDecision::Allow,
        normalized_host: Some(normalized_host),
        matched_domain: None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entry(domain: &str) -> TrackerEntry {
        TrackerEntry {
            domain: domain.into(),
            category: "analytics".into(),
            include_subdomains: true,
            rationale: "Dedicated analytics collection endpoint.".into(),
        }
    }

    #[test]
    fn canonical_matching_respects_host_labels_and_normalization() {
        let engine = BlockingEngine::default();
        engine
            .configure(
                true,
                vec![entry("doubleclick.net"), entry("google-analytics.com")],
            )
            .unwrap();

        assert_eq!(
            engine.classify("https://doubleclick.net/pixel"),
            MatchOutcome {
                decision: MatchDecision::Block,
                normalized_host: Some("doubleclick.net".into()),
                matched_domain: Some("doubleclick.net".into()),
            }
        );
        assert_eq!(
            engine
                .classify("https://stats.doubleclick.net/collect")
                .decision,
            MatchDecision::Block
        );
        assert_eq!(
            engine.classify("https://Analytics.Google-Analytics.COM.:443/event"),
            MatchOutcome {
                decision: MatchDecision::Block,
                normalized_host: Some("analytics.google-analytics.com".into()),
                matched_domain: Some("google-analytics.com".into()),
            }
        );
        for allowed in [
            "https://notdoubleclick.net/",
            "https://doubleclick.net.example.org/",
            "https://example.org/redirect/doubleclick.net",
            "https://example.org/?next=https%3A%2F%2Fdoubleclick.net",
            "https://criteo.co.uk/",
        ] {
            assert_eq!(engine.classify(allowed).decision, MatchDecision::Allow);
        }
        assert_eq!(
            engine.classify("https://exa mple.org/").decision,
            MatchDecision::Invalid
        );
        assert_eq!(
            engine.classify("file:///tmp/doubleclick.net").decision,
            MatchDecision::Invalid
        );
    }

    #[test]
    fn disabled_engine_never_blocks_valid_network_hosts() {
        let engine = BlockingEngine::default();
        engine
            .configure(false, vec![entry("doubleclick.net")])
            .unwrap();
        assert_eq!(
            engine.classify("https://doubleclick.net").decision,
            MatchDecision::Allow
        );
    }

    #[test]
    fn malformed_or_unbounded_policy_is_rejected_without_replacing_last_good_rules() {
        let engine = BlockingEngine::default();
        engine
            .configure(true, vec![entry("doubleclick.net")])
            .unwrap();
        assert!(engine
            .configure(true, vec![entry("DoubleClick.net")])
            .is_err());
        assert_eq!(
            engine.classify("https://doubleclick.net").decision,
            MatchDecision::Block
        );
        assert!(engine.configure(true, Vec::new()).is_err());
    }
}
