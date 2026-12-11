"""Offline deployment invariants: python3 -m unittest discover -s scripts/order-service -p 'test_*.py'."""
import importlib.util
from pathlib import Path
import subprocess
import unittest
from unittest.mock import patch
spec = importlib.util.spec_from_file_location('deploy', Path(__file__).with_name('deploy.py'))
deploy = importlib.util.module_from_spec(spec)
spec.loader.exec_module(deploy)

class DeploymentTests(unittest.TestCase):
    def test_digest_tracks_configuration_template_and_code_but_not_dict_order(self):
        base = {'PortalUrl': 'https://example.com/', 'ApiCodeSha256': 'code1'}
        digest = deploy.release_revision(b'template1', base)
        self.assertEqual(digest, deploy.release_revision(b'template1', dict(reversed(list(base.items())))))
        for changed in [{'PortalUrl': 'https://example.com/test/'}, {'ApiCodeSha256': 'code2'}]:
            self.assertNotEqual(digest, deploy.release_revision(b'template1', base | changed))
        self.assertNotEqual(digest, deploy.release_revision(b'template2', base))

    def test_existing_object_does_not_create_new_version(self):
        with patch.object(deploy, 'aws', return_value={'VersionId':'existing'}) as aws:
            self.assertEqual(deploy.artifact_version('bucket','key','file'), 'existing')
            aws.assert_called_once_with('s3api','head-object','--bucket','bucket','--key','key')

    def test_absent_object_is_created_conditionally(self):
        missing = subprocess.CalledProcessError(1, 'aws', stderr='An error occurred (404)')
        with patch.object(deploy, 'aws', side_effect=[missing, {'VersionId':'created'}]) as aws:
            self.assertEqual(deploy.artifact_version('bucket','key','file'), 'created')
            self.assertIn('--if-none-match', aws.call_args.args)

    def test_access_denial_does_not_trigger_upload(self):
        denied = subprocess.CalledProcessError(1, 'aws', stderr='An error occurred (403)')
        with patch.object(deploy, 'aws', side_effect=denied) as aws:
            with self.assertRaises(subprocess.CalledProcessError):
                deploy.artifact_version('bucket','key','file')
            self.assertEqual(aws.call_count, 1)
