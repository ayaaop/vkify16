<?php

declare(strict_types=1);

if (!function_exists('vkifyShareText')) {
    function vkifyShareText(?string $value, int $limit): string
    {
        $value = trim(preg_replace('/\s+/u', ' ', $value ?? '') ?? '');
        return mb_strimwidth($value, 0, $limit, '…', 'UTF-8');
    }

    function vkifyShareUrl(?string $value, string $baseUrl): ?string
    {
        if ($value === null || $value === '' || preg_match('/[\x00-\x20\x7f\\\\]/', $value)) {
            return null;
        }

        if (str_starts_with($value, '/') && !str_starts_with($value, '//')) {
            $value = $baseUrl . $value;
        }

        $parts = parse_url($value);
        if (empty($parts['host']) || !in_array(strtolower($parts['scheme'] ?? ''), ['http', 'https'], true)
            || isset($parts['user']) || isset($parts['pass'])) {
            return null;
        }

        return $value;
    }

    function vkifySharePhoto(?\openvk\Web\Models\Entities\Photo $photo): ?string
    {
        if (!$photo || $photo->getAccessKey() || $photo->isAccessKeyProvided() || $photo->isPrivate()
            || $photo->isAnonymous() || !$photo->canBeViewedBy(null, null, false)) {
            return null;
        }

        $owner = $photo->getOwner();
        if ($owner->isBanned() || $owner->isDeleted() || !$owner->canBeViewedBy(null, true, false)) {
            return null;
        }

        return $photo->getURLBySizeId('normal');
    }
}

if (!function_exists('vkifyExpandReplyPage')) {
    function vkifyExpandReplyPage(\openvk\Web\Models\Entities\Postable $target, array $comments, int $total, bool $newestFirst): array
    {
        if (!$comments || count($comments) >= $total || ($_COOKIE['vkify16_reply_tree'] ?? '1') === '0') {
            return $comments;
        }

        $frontier = array_map(static fn ($comment) => $comment->getId(), $comments);
        $seen = array_fill_keys($frontier, true);
        $db = \Chandler\Database\DatabaseConnection::i()->getContext();
        $order = $newestFirst ? 'created DESC, id DESC' : 'created ASC, id ASC';
        $remaining = 40;

        // Bound both the number of extra rows and the number of lookups for deep chains.
        for ($level = 0; $level < 8 && $frontier && $remaining > 0; $level++) {
            $replies = $db->table('comments')->where([
                'model' => get_class($target),
                'target' => $target->getId(),
                'deleted' => false,
                'reply_to' => $frontier,
            ])->where('id NOT IN ?', array_keys($seen))->order($order)->limit($remaining);
            $frontier = [];
            foreach ($replies as $row) {
                $reply = new \openvk\Web\Models\Entities\Comment($row);
                $id = $reply->getId();
                $seen[$id] = true;
                $frontier[] = $id;
                $comments[] = $reply;
                $remaining--;
            }
        }

        return $comments;
    }
}

if (!function_exists('vkifyAudioPlaylistPreview')) {
    function vkifyAudioPlaylistPreview(int $ownerId): array
    {
        $audios = new \openvk\Web\Models\Repositories\Audios();
        return iterator_to_array($audios->getPlaylistsByEntityId($ownerId, 0, 5), false);
    }
}

if (!function_exists('vkifyTruncateFormattedHtml')) {
    function vkifyTruncateFormattedHtml(string $html, int $limit, int $lineLimit): string
    {
        preg_match_all('/<[^>]+>|&[^;\s]{1,9};|./us', $html, $tokens);
        $result = '';
        $printed = 0;
        $lines = 1;
        $tags = [];

        foreach ($tokens[0] as $token) {
            if ($printed >= $limit
                || (preg_match('%^<br\s*/?>$%i', $token) && $lines++ >= $lineLimit)) {
                $result .= '…';
                break;
            }

            $result .= $token;
            if (preg_match('%^</([a-z0-9]+)>%i', $token)) {
                array_pop($tags);
            } elseif (preg_match('%^<([a-z0-9]+)%i', $token, $match)) {
                $tag = strtolower($match[1]);
                if (!in_array($tag, ['br', 'img', 'hr', 'input', 'meta', 'link'], true)) {
                    $tags[] = $tag;
                }
            } else {
                $printed++;
            }
        }

        while ($tag = array_pop($tags)) {
            $result .= "</$tag>";
        }
        return $result;
    }
}

if (!function_exists('vkifyNoticeHtml')) {
    function vkifyNoticeHtml(string $message): string
    {
        static $purifier;
        if (!$purifier) {
            $config = HTMLPurifier_Config::createDefault();
            $config->set('Cache.DefinitionImpl', null);
            $config->set('HTML.Allowed', 'a[href],b,strong,i,em,br,p,ul,ol,li,code');
            $config->set('URI.AllowedSchemes', ['http' => true, 'https' => true, 'mailto' => true]);
            $purifier = new HTMLPurifier($config);
        }
        return $purifier->purify($message);
    }
}

if (!function_exists('vkifyGroupStatsGraphData')) {
    function vkifyGroupStatsGraphData(?array $stats): array
    {
        $lines = [];
        foreach ($stats ?? [] as $series) {
            $points = [];
            foreach ($series['x'] as $i => $day) {
                // The backend numbers slots oldest (1) to newest (7), not days ago.
                $points[] = [
                    strtotime('-' . (8 - (int) $day) . ' day midnight'),
                    (float) ($series['y'][$i] ?? 0),
                ];
            }
            usort($points, fn($a, $b) => $a[0] <=> $b[0]);
            $lines[] = [
                'name' => $series['name'],
                'c' => hexdec(ltrim($series['line']['color'], '#')),
                'f' => isset($series['fill']),
                'd' => $points,
            ];
        }
        return $lines;
    }
}

if (!function_exists('vkifyFormatCount')) {
    function vkifyFormatCount(int|float $n): string
    {
        if ($n >= 1000000) {
            return round($n / 1000000, 1) . 'M';
        }
        if ($n >= 1000) {
            return round($n / 1000, 1) . 'K';
        }
        return (string) $n;
    }
}

if (!function_exists('vkifyFormatCountSpaced')) {
    function vkifyFormatCountSpaced(int|float $n): string
    {
        if ($n >= 1000000) {
            return round($n / 1000000, 1) . 'M';
        }
        if ($n >= 1000) {
            return number_format($n, 0, '', "\u{00A0}");
        }
        return (string) $n;
    }
}

if (!function_exists('vkifyGetPostLikeFaces')) {
    function vkifyGetPostLikeFaces(\openvk\Web\Models\Entities\Postable $post, ?\openvk\Web\Models\Entities\User $viewer): array
    {
        $liked = $viewer && $post->hasLikeFrom($viewer);
        $faces = $liked ? [$viewer] : [];

        foreach ($post->getLikers(1, 3) as $liker) {
            if ($viewer && $liker->getId() === $viewer->getId()) {
                continue;
            }

            $faces[] = $liker;
            if (sizeof($faces) >= 2) {
                break;
            }
        }

        return ['faces' => $faces, 'liked' => $liked];
    }
}

if (!function_exists('vkifyDocGlyph')) {
    function vkifyDocGlyph(string $ext): array
    {
        return match (strtolower($ext)) {
            'mp3', 'flac'                  => ['attach-doctype-audio', 16, 18],
            'zip', '7z', 'rar'             => ['attach-doctype-archive', 6, 30],
            'webm', 'mp4', 'avi'           => ['attach-doctype-video', 20, 14],
            'djvu', 'ps', 'pdf', 'fb2'     => ['attach-doctype-book', 20, 17],
            'sketch'                       => ['attach-doctype-sketch', 24, 20],
            default                        => ['attach-doctype-doc', 18, 18],
        };
    }
}

if (!function_exists('vkifyPhotoEditReferences')) {
    function vkifyPhotoEditReferences(\openvk\Web\Models\Entities\Photo $photo, \openvk\Web\Models\Entities\User $viewer): array
    {
        $posts = [];
        try {
            foreach ($photo->getParents() as $parent) {
                if (!$parent || $parent->isDeleted()) {
                    continue;
                }
                if (!$parent instanceof \openvk\Web\Models\Entities\Post
                    || $parent instanceof \openvk\Web\Models\Entities\Comment
                    || !$parent->canBeEditedBy($viewer)) {
                    return ['editable' => false, 'posts' => []];
                }
                $posts[] = $parent->getTargetWall() . '_' . $parent->getVirtualId();
            }
        } catch (\Throwable $e) {
            return ['editable' => false, 'posts' => []];
        }

        return ['editable' => true, 'posts' => array_values(array_unique($posts))];
    }
}

if (!function_exists('vkifyPhotoDims')) {
    function vkifyPhotoDims(\openvk\Web\Models\Entities\Photo $photo, string $size = 'small'): array
    {
        $sizeObj = ($photo->getSizes() ?? [])[$size] ?? null;
        if ($sizeObj && $sizeObj->width) {
            return [(int) $sizeObj->width, (int) $sizeObj->height];
        }

        return $photo->getDimensions();
    }
}
