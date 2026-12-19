import React, { useState } from 'react';
import PatternMatcher from '../../components/PatternMatcher';

/** PatternMatcher with its ticks held outside it, as App holds them. */
export default function PatternMatcherHost(props) {
  const [wordlists, setWordlists] = useState(['comprehensive']);
  return <PatternMatcher wordlists={wordlists} onWordlistsChange={setWordlists} {...props} />;
}
