import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import '../../../styles/discovery.css';

interface Props {
  initialValue?: string;
  onSearch: (term: string) => void;
}

/** Debounced search: one request after the member stops typing for 400 ms. */
export default function PeopleSearch({ initialValue = '', onSearch }: Props) {
  const [term, setTerm] = useState(initialValue);

  useEffect(() => {
    setTerm(initialValue);
  }, [initialValue]);

  useEffect(() => {
    const trimmed = term.trim();
    if (trimmed === (initialValue ?? '').trim()) return;
    const timer = window.setTimeout(() => onSearch(trimmed), 400);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [term]);

  return (
    <form
      className="people-search"
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        onSearch(term.trim());
      }}
    >
      <label className="visually-hidden" htmlFor="people-search-input">
        Search members by name, username, country, city, profession, skills or interests
      </label>
      <Search size={17} aria-hidden="true" className="people-search-icon" />
      <input
        id="people-search-input"
        className="input people-search-input"
        type="search"
        value={term}
        maxLength={80}
        placeholder="Search by name, username, country, city, profession, skills or interests"
        onChange={(event) => setTerm(event.target.value)}
      />
      <button type="submit" className="btn btn-primary">
        Search
      </button>
    </form>
  );
}
